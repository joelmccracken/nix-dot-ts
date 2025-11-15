import ts from "typescript";
import { readFile, writeFile } from "fs/promises";

/**
 * Compiles a TypeScript file to Nix code
 */
export function compileToNix(sourceCode: string, fileName: string = "input.ts"): string {
  // Create a source file from the TypeScript code
  const sourceFile = ts.createSourceFile(
    fileName,
    sourceCode,
    ts.ScriptTarget.Latest,
    true
  );

  // Convert the AST to Nix code
  return convertNode(sourceFile);
}

/**
 * Converts a TypeScript AST node to Nix code
 */
function convertNode(node: ts.Node): string {
  // Handle SourceFile
  if (ts.isSourceFile(node)) {
    // Find the default export
    for (const statement of node.statements) {
      if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
        return convertNode(statement.expression);
      }
    }
    throw new Error("No default export found");
  }

  // Handle string literals
  if (ts.isStringLiteral(node)) {
    // In Nix, strings are also quoted with double quotes
    return `"${node.text}"`;
  }

  // Handle array literals
  if (ts.isArrayLiteralExpression(node)) {
    // In Nix, arrays are written as [ elem1 elem2 elem3 ]
    const elements = node.elements.map(elem => convertNode(elem));
    return `[ ${elements.join(" ")} ]`;
  }

  throw new Error(`Unsupported node kind: ${ts.SyntaxKind[node.kind]}`);
}

/**
 * Compiles a TypeScript file to a Nix file
 */
export async function compileFileToNix(inputPath: string, outputPath: string): Promise<void> {
  const sourceCode = await readFile(inputPath, "utf-8");
  const nixCode = compileToNix(sourceCode, inputPath);
  await writeFile(outputPath, nixCode + "\n", "utf-8");
}
