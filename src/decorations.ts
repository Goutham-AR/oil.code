import * as vscode from "vscode";
import * as path from "path";
import { getNerdFontFileIcon } from "./nerd-fonts";
import { getOilState } from "./state/oilState";
import { buildMetadataPrefix, getGroupDisplay, getOwnerDisplay } from "./utils/metadataUtils";
import { getMetadataColumnsSetting, getShowMetadataSetting } from "./utils/settings";
import { normalizePathToUri, removeTrailingSlash } from "./utils/pathUtils";

// Create decoration type for hidden prefix
const hiddenPrefixDecoration = vscode.window.createTextEditorDecorationType({
  textDecoration: "none; font-size: 0pt",
  rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
});

// Get file icon based on file extension or type
function getFileIcon(fileName: string, isDirectory: boolean): string {
  if (isDirectory) {
    return "📁 "; // Folder icon
  }

  const ext = path.extname(fileName).toLowerCase();

  // Map common extensions to icons
  switch (ext) {
    case ".html":
    case ".htm":
      return "🌐"; // HTML
    case ".js":
    case ".ts":
    case ".sh":
    case ".bash":
    case ".zsh":
    case ".ksh":
    case ".fish":
    case ".bat":
    case ".cmd":
    case ".ps1":
      return "📜"; // Scripts
    case ".jsx":
    case ".tsx":
      return "⚛️"; // React components
    case ".css":
    case ".scss":
    case ".sass":
    case ".less":
      return "#"; // CSS
    case ".md":
      return "⬇︎"; // Markdown
    case ".java":
    case ".class":
    case ".jar":
      return "☕"; // Java
    case ".py":
    case ".pyc":
    case ".pyo":
      return "🐍"; // Python
    case ".rb":
    case ".gem":
      return "💎"; // Ruby
    case ".php":
    case ".phtml":
      return "🐘"; // PHP
    case ".go":
      return "🐹"; // Go
    case ".rs":
      return "🦀"; // Rust
    case ".c":
    case ".cpp":
    case ".cxx":
    case ".h":
    case ".hpp":
    case ".hxx":
      return "C"; // C/C++
    case ".swift":
      return "🦄"; // Swift
    case ".png":
    case ".jpg":
    case ".jpeg":
    case ".gif":
    case ".svg":
    case ".bmp":
      return "🖼️"; // Images
    case ".mp3":
    case ".wav":
    case ".flac":
    case ".ogg":
    case ".m4a":
    case ".aac":
    case ".wma":
      return "🎵"; // Audio
    case ".mp4":
    case ".mov":
    case ".avi":
      return "🎬"; // Video
    case ".zip":
    case ".tar":
    case ".gz":
    case ".rar":
      return "📦"; // Archives
    case ".exe":
    case ".dll":
    case ".app":
    case ".apk":
    case ".iso":
    case ".bin":
      return "⚙️"; // Executables
    case ".gitignore":
    case ".gitattributes":
      return "🔧"; // Git files
    default:
      return "📄"; // Default file icon
  }
}

// Decoration types for different file types (created on demand)
const fileIconDecorations = new Map<string, vscode.TextEditorDecorationType>();
const metadataIconDecoration = vscode.window.createTextEditorDecorationType({});

interface FileLineData {
  line: number;
  identifier: string;
  prefixLength: number;
  fileName: string;
  isDirectory: boolean;
  icon: string;
  iconColor: string;
  iconKey: string;
  fullPath: string | null;
}

// Apply decorations to hide prefixes
export function updateDecorations(editor: vscode.TextEditor | undefined) {
  if (!editor || editor.document.languageId !== "oil") {
    return;
  }

  const document = editor.document;
  const hiddenRanges: vscode.Range[] = [];
  const fileLines: FileLineData[] = [];

  // Clear previous icon decorations
  fileIconDecorations.forEach((decoration) => {
    editor.setDecorations(decoration, []);
  });
  editor.setDecorations(metadataIconDecoration, []);

  // Track icon decorations for this update
  const iconDecorations = new Map<string, vscode.Range[]>();
  const metadataDecorationOptions: vscode.DecorationOptions[] = [];

  // Add icon after the prefix and space
  // Get appropriate icon based on configuration
  const config = vscode.workspace.getConfiguration("oil-code");
  const hasNerdFont = config.get("hasNerdFont") === true;
  const showMetadata = getShowMetadataSetting();
  const metadataColumns = getMetadataColumnsSetting();
  const oilState = getOilState();
  const fallbackPathByIdentifier = new Map<string, string>();

  if (showMetadata && oilState) {
    const currentPathKey = removeTrailingSlash(
      normalizePathToUri(oilState.currentPath)
    );
    const previousListing = oilState.visitedPaths.get(currentPathKey) || [];

    for (const listedLine of previousListing) {
      const listedMatch = listedLine.match(/^(\/\d{3})\s+(.*)$/);
      if (!listedMatch) {
        continue;
      }

      const listedIdentifier = listedMatch[1];
      const listedName = listedMatch[2].trim();
      if (listedName === "../") {
        continue;
      }

      const listedCleanName = listedName.endsWith("/")
        ? listedName.slice(0, -1)
        : listedName;
      fallbackPathByIdentifier.set(
        listedIdentifier,
        path.join(oilState.currentPath, listedCleanName)
      );
    }
  }

  // Find all matches of "/ddd " pattern at the start of lines
  for (let i = 0; i < document.lineCount; i++) {
    const line = document.lineAt(i);
    const text = line.text;

    // Match /ddd pattern at start of line
    const match = text.match(/^(\/\d{3} )(.*)/);
    if (match) {
      const identifier = match[1].trim();
      const prefixLength = match[1].length;
      const fileName = match[2].trim();
      const isDirectory = fileName.endsWith("/");

      // Hide the prefix
      const startPos = new vscode.Position(i, 0);
      const endPos = new vscode.Position(i, prefixLength);
      hiddenRanges.push(new vscode.Range(startPos, endPos));

      let icon;
      let fontColor = "inherit";
      let iconKey = "";
      if (hasNerdFont) {
        const {
          icon: nerdIcon,
          color,
          extension,
        } = getNerdFontFileIcon(fileName, isDirectory);
        icon = nerdIcon;
        fontColor = color;
        iconKey = extension;
      } else {
        icon = getFileIcon(fileName, isDirectory);
        iconKey = isDirectory ? "directory" : path.extname(fileName) || "file";
      }

      const normalizedIcon = icon.trimEnd();
      const cleanName = isDirectory ? fileName.slice(0, -1) : fileName;
      const fullPath =
        fileName !== "../" && oilState
          ? path.join(oilState.currentPath, cleanName)
          : null;

      fileLines.push({
        line: i,
        identifier,
        prefixLength,
        fileName,
        isDirectory,
        icon: normalizedIcon,
        iconColor: fontColor,
        iconKey,
        fullPath,
      });

      if (!showMetadata) {
        // Create decoration type if it doesn't exist
        if (!fileIconDecorations.has(iconKey)) {
          fileIconDecorations.set(
            iconKey,
            vscode.window.createTextEditorDecorationType({
              before: {
                contentText: normalizedIcon,
                width: "1.5em",
                color: fontColor,
              },
            })
          );
        }

        // Get or create the ranges array for this icon type
        if (!iconDecorations.has(iconKey)) {
          iconDecorations.set(iconKey, []);
        }

        // Add decoration range at the beginning of visible part
        iconDecorations
          .get(iconKey)!
          .push(
            new vscode.Range(
              new vscode.Position(i, prefixLength),
              new vscode.Position(i, prefixLength)
            )
          );
      }

      // If cursor is within the prefix area, move it to the first visible character
      for (let selection of editor.selections) {
        if (
          selection.active.line === i &&
          selection.active.character < prefixLength
        ) {
          const newPosition = new vscode.Position(i, prefixLength);
          const newSelection = new vscode.Selection(newPosition, newPosition);

          // Use a timeout to ensure this happens after all current operations
          setTimeout(() => {
            if (editor) {
              editor.selection = newSelection;
            }
          }, 0);
        }
      }
    }
  }

  // Apply the hidden prefix decoration
  editor.setDecorations(hiddenPrefixDecoration, hiddenRanges);

  if (showMetadata && oilState) {
    let ownerWidth = 0;
    let groupWidth = 0;

    // First pass to compute dynamic owner/group widths for aligned columns.
    for (const fileLine of fileLines) {
      if (!fileLine.fullPath) {
        continue;
      }

      const nativeStat = oilState.nativeFileStats.get(fileLine.fullPath);
      ownerWidth = Math.max(ownerWidth, getOwnerDisplay(nativeStat).length);
      groupWidth = Math.max(groupWidth, getGroupDisplay(nativeStat).length);
    }

    for (const fileLine of fileLines) {
      let contentText = `${fileLine.icon} `;

      if (fileLine.fullPath && fileLine.fileName !== "../") {
        const fallbackPath = fallbackPathByIdentifier.get(fileLine.identifier);
        const statPath = oilState.fileStats.has(fileLine.fullPath)
          ? fileLine.fullPath
          : fallbackPath;
        const vsStat = statPath ? oilState.fileStats.get(statPath) : undefined;
        const nativeStat = statPath
          ? oilState.nativeFileStats.get(statPath)
          : undefined;
        const metadataPrefix = buildMetadataPrefix(
          vsStat,
          nativeStat,
          fileLine.isDirectory,
          metadataColumns,
          ownerWidth,
          groupWidth
        );
        contentText = `${metadataPrefix}${fileLine.icon} `;
      }

      metadataDecorationOptions.push({
        range: new vscode.Range(
          new vscode.Position(fileLine.line, fileLine.prefixLength),
          new vscode.Position(fileLine.line, fileLine.prefixLength)
        ),
        renderOptions: {
          before: {
            contentText,
            color: new vscode.ThemeColor("tab.inactiveForeground"),
          },
        },
      });
    }

    editor.setDecorations(metadataIconDecoration, metadataDecorationOptions);
  } else {
    // Apply file type icon decorations
    for (const [iconKey, ranges] of iconDecorations.entries()) {
      const decoration = fileIconDecorations.get(iconKey);
      if (decoration) {
        editor.setDecorations(decoration, ranges);
      }
    }
  }
}

// Disposable for cleanup
let decorationUpdateListener: vscode.Disposable | null = null;
let handlingCursorMovement = false;

// Start tracking decorations for the current editor
export function activateDecorations(context: vscode.ExtensionContext) {
  // Update decorations for active editor
  if (vscode.window.activeTextEditor) {
    updateDecorations(vscode.window.activeTextEditor);
  }

  // Update when editor changes or content changes
  decorationUpdateListener = vscode.window.onDidChangeActiveTextEditor(
    (editor) => {
      updateDecorations(editor);
    }
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        event.affectsConfiguration("oil-code.showMetadata") ||
        event.affectsConfiguration("oil-code.metadataColumns") ||
        event.affectsConfiguration("oil-code.hasNerdFont")
      ) {
        updateDecorations(vscode.window.activeTextEditor);
      }
    })
  );

  // Add listener for cursor position changes to prevent entering hidden prefix area
  context.subscriptions.push(
    vscode.window.onDidChangeTextEditorSelection((event) => {
      const editor = event.textEditor;

      // Only handle if it's an oil file and we're not already handling movement
      if (editor.document.languageId !== "oil" || handlingCursorMovement) {
        return;
      }

      handlingCursorMovement = true;

      const document = editor.document;
      const newSelections: vscode.Selection[] = [];
      let selectionChanged = false;

      // Check each selection to see if it's in a hidden area
      for (const selection of editor.selections) {
        const line = selection.active.line;
        const character = selection.active.character;
        const lineText = document.lineAt(line).text;

        // Check if this line has a hidden prefix
        const match = lineText.match(/^(\/\d{3} )/);
        if (match && character < match[1].length) {
          // Cursor is in hidden area, move it to the first visible character
          const newPosition = new vscode.Position(line, match[1].length);
          newSelections.push(new vscode.Selection(newPosition, newPosition));
          selectionChanged = true;
        } else {
          // Keep the selection as is
          newSelections.push(selection);
        }
      }

      // If any selections were adjusted, update them
      if (selectionChanged) {
        editor.selections = newSelections;
      }

      handlingCursorMovement = false;
    })
  );

  function decorateDocument(document: vscode.TextDocument) {
    const editors = vscode.window.visibleTextEditors.filter(
      (editor) => editor.document.uri === document.uri
    );

    editors.forEach((editor) => {
      updateDecorations(editor);
      if (!editor) {
        return;
      }
      const firstLine = document.lineAt(0).text;
      const match = firstLine.match(/^(\/\d{3} )/);
      const isEditingLine = document
        .lineAt(editor.selection.start.line)
        .text.startsWith("/");
      if (
        match &&
        isEditingLine &&
        editor.selection.start.character < match[1].length
      ) {
        const newPosition = new vscode.Position(0, match[1].length);
        editor.selection = new vscode.Selection(newPosition, newPosition);
      }
    });
  }

  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((event) => {
      const changeIsMoreThanOneCharacter = event.contentChanges.some(
        (change) => change.text.length !== 1
      );
      if (event.document.languageId === "oil" && changeIsMoreThanOneCharacter) {
        decorateDocument(event.document);
      }
    })
  );

  // Handle initial file open to position cursor correctly
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((document) => {
      if (document.languageId === "oil") {
        // Position cursor on first visible character on document open
        setTimeout(() => {
          decorateDocument(document);
        }, 50); // Small delay to ensure document is fully loaded
      }
    })
  );

  // Make sure we clean up all decorations
  context.subscriptions.push(decorationUpdateListener, {
    dispose: () => {
      hiddenPrefixDecoration.dispose();
      fileIconDecorations.forEach((decoration) => decoration.dispose());
      fileIconDecorations.clear();

      if (decorationUpdateListener) {
        decorationUpdateListener.dispose();
        decorationUpdateListener = null;
      }
    },
  });
}
