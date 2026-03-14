import * as fs from "fs";
import * as os from "os";
import * as vscode from "vscode";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const uidNameCache = new Map<number, string>();
const gidNameCache = new Map<number, string>();

let passwdLoaded = false;
let groupLoaded = false;

function pad2(value: number): string {
  return value.toString().padStart(2, "0");
}

function loadPasswdUsers() {
  if (passwdLoaded) {
    return;
  }
  passwdLoaded = true;

  try {
    const passwdContent = fs.readFileSync("/etc/passwd", "utf8");
    const lines = passwdContent.split(/\r?\n/);

    for (const line of lines) {
      if (!line || line.startsWith("#")) {
        continue;
      }

      const [userName, , uid] = line.split(":");
      if (!userName || !uid) {
        continue;
      }

      const parsedUid = Number.parseInt(uid, 10);
      if (!Number.isNaN(parsedUid)) {
        uidNameCache.set(parsedUid, userName);
      }
    }
  } catch {
    // Best-effort lookup only.
  }
}

function loadGroupNames() {
  if (groupLoaded) {
    return;
  }
  groupLoaded = true;

  try {
    const groupContent = fs.readFileSync("/etc/group", "utf8");
    const lines = groupContent.split(/\r?\n/);

    for (const line of lines) {
      if (!line || line.startsWith("#")) {
        continue;
      }

      const [groupName, , gid] = line.split(":");
      if (!groupName || !gid) {
        continue;
      }

      const parsedGid = Number.parseInt(gid, 10);
      if (!Number.isNaN(parsedGid)) {
        gidNameCache.set(parsedGid, groupName);
      }
    }
  } catch {
    // Best-effort lookup only.
  }
}

export function formatFileSize(bytes: number): string {
  const SIZE_COLUMN_WIDTH = 4;
  const VALUE_WIDTH = SIZE_COLUMN_WIDTH - 1;

  const units = ["B", "K", "M", "G", "T"];
  let size = Math.max(0, bytes);
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }

  let valueText: string;
  if (unitIndex === 0 || size >= 10) {
    valueText = Math.round(size).toString();
  } else {
    valueText = size.toFixed(1);
  }

  // Keep size column width stable at 4 chars total.
  // Right-align the combined token (value + unit), dired-style.
  const truncatedValue =
    valueText.length > VALUE_WIDTH
      ? valueText.slice(0, VALUE_WIDTH)
      : valueText;
  const token = `${truncatedValue}${units[unitIndex]}`;
  return token.padStart(SIZE_COLUMN_WIDTH, " ").slice(-SIZE_COLUMN_WIDTH);
}

export function formatModifiedDate(mtimeMs: number): string {
  const date = new Date(mtimeMs);
  const month = MONTHS[date.getMonth()] || "???";
  const day = pad2(date.getDate());
  const currentYear = new Date().getFullYear();

  if (date.getFullYear() === currentYear) {
    return `${month} ${day} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  return `${month} ${day}  ${date.getFullYear()}`;
}

export function formatPermissions(mode: number, isDirectory: boolean): string {
  const permissions = mode & 0o777;
  const symbols: string[] = [];

  const masks = [
    [0o400, "r"],
    [0o200, "w"],
    [0o100, "x"],
    [0o040, "r"],
    [0o020, "w"],
    [0o010, "x"],
    [0o004, "r"],
    [0o002, "w"],
    [0o001, "x"],
  ] as const;

  for (const [mask, symbol] of masks) {
    symbols.push((permissions & mask) === mask ? symbol : "-");
  }

  return `${isDirectory ? "d" : "-"}${symbols.join("")}`;
}

export function resolveOwner(uid: number): string {
  if (uidNameCache.has(uid)) {
    return uidNameCache.get(uid)!;
  }

  try {
    if (typeof process.getuid === "function" && process.getuid() === uid) {
      const currentUser = os.userInfo().username;
      uidNameCache.set(uid, currentUser);
      return currentUser;
    }
  } catch {
    // Fall through to other lookup methods.
  }

  loadPasswdUsers();
  if (uidNameCache.has(uid)) {
    return uidNameCache.get(uid)!;
  }

  const fallback = String(uid);
  uidNameCache.set(uid, fallback);
  return fallback;
}

export function resolveGroup(gid: number): string {
  if (gidNameCache.has(gid)) {
    return gidNameCache.get(gid)!;
  }

  loadGroupNames();
  if (gidNameCache.has(gid)) {
    return gidNameCache.get(gid)!;
  }

  const fallback = String(gid);
  gidNameCache.set(gid, fallback);
  return fallback;
}

export function getOwnerDisplay(nativeStat: fs.Stats | undefined): string {
  if (!nativeStat) {
    return "";
  }
  return resolveOwner(nativeStat.uid);
}

export function getGroupDisplay(nativeStat: fs.Stats | undefined): string {
  if (!nativeStat) {
    return "";
  }
  return resolveGroup(nativeStat.gid);
}

export function buildMetadataPrefix(
  vsStat: vscode.FileStat | undefined,
  nativeStat: fs.Stats | undefined,
  isDirectory: boolean,
  columns: string[],
  ownerWidth: number,
  groupWidth: number
): string {
  if (!vsStat || columns.length === 0) {
    return "";
  }

  const parts: string[] = [];

  for (const column of columns) {
    switch (column) {
      case "permissions": {
        if (nativeStat) {
          parts.push(formatPermissions(nativeStat.mode, isDirectory));
        }
        break;
      }
      case "owner": {
        if (nativeStat) {
          const owner = getOwnerDisplay(nativeStat);
          parts.push(owner.padEnd(ownerWidth, " "));
        }
        break;
      }
      case "group": {
        if (nativeStat) {
          const group = getGroupDisplay(nativeStat);
          parts.push(group.padEnd(groupWidth, " "));
        }
        break;
      }
      case "size": {
        parts.push(formatFileSize(vsStat.size));
        break;
      }
      case "modified": {
        parts.push(formatModifiedDate(vsStat.mtime));
        break;
      }
      default:
        break;
    }
  }

  if (parts.length === 0) {
    return "";
  }

  // Use non-breaking spaces so column padding is preserved in decoration content.
  return `${parts.join("  ")}  `.replace(/ /g, "\u00A0");
}
