import ts from "typescript";
import { readFile, writeFile } from "fs/promises";

/**
 * Intermediate AST representation
 * This represents the subset of TypeScript/Nix features we support
 */
type NixExpr =
  | { type: "string"; value: string }
  | { type: "list"; elements: NixExpr[] }
  | { type: "attrset"; attrs: Record<string, NixExpr> };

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

  // Convert TypeScript AST to intermediate AST
  const intermediateAST = tsToIntermediate(sourceFile);

  // Generate Nix code from intermediate AST
  return generateNix(intermediateAST);
}

/**
 * Converts TypeScript AST to intermediate AST
 */
function tsToIntermediate(node: ts.Node): NixExpr {
  // Handle SourceFile
  if (ts.isSourceFile(node)) {
    // Find the default export
    for (const statement of node.statements) {
      if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
        return tsToIntermediate(statement.expression);
      }
    }
    throw new Error("No default export found");
  }

  // Handle string literals
  if (ts.isStringLiteral(node)) {
    return { type: "string", value: node.text };
  }

  // Handle array literals
  if (ts.isArrayLiteralExpression(node)) {
    const elements = node.elements.map(elem => tsToIntermediate(elem));
    return { type: "list", elements };
  }

  // Handle object literals
  if (ts.isObjectLiteralExpression(node)) {
    const attrs: Record<string, NixExpr> = {};
    for (const property of node.properties) {
      if (ts.isPropertyAssignment(property)) {
        // Get the property name
        let key: string;
        if (ts.isIdentifier(property.name)) {
          key = property.name.text;
        } else if (ts.isStringLiteral(property.name)) {
          key = property.name.text;
        } else {
          throw new Error(`Unsupported property name kind: ${ts.SyntaxKind[property.name.kind]}`);
        }
        // Convert the property value
        attrs[key] = tsToIntermediate(property.initializer);
      } else {
        throw new Error(`Unsupported property kind: ${ts.SyntaxKind[property.kind]}`);
      }
    }
    return { type: "attrset", attrs };
  }

  throw new Error(`Unsupported node kind: ${ts.SyntaxKind[node.kind]}`);
}

/**
 * Generates Nix code from intermediate AST
 */
function generateNix(expr: NixExpr): string {
  switch (expr.type) {
    case "string":
      return `"${expr.value}"`;

    case "list":
      const elements = expr.elements.map(elem => generateNix(elem));
      return `[ ${elements.join(" ")} ]`;

    case "attrset":
      const attrs = Object.entries(expr.attrs).map(([key, value]) => {
        // Quote the key if it contains special characters or is a Nix keyword
        const quotedKey = /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(key) ? key : `"${key}"`;
        return `${quotedKey} = ${generateNix(value)};`;
      });
      return `{ ${attrs.join(" ")} }`;

    default:
      throw new Error(`Unsupported expression type: ${(expr as any).type}`);
  }
}

/**
 * Compiles a TypeScript file to a Nix file
 */
export async function compileFileToNix(inputPath: string, outputPath: string): Promise<void> {
  const sourceCode = await readFile(inputPath, "utf-8");
  const nixCode = compileToNix(sourceCode, inputPath);
  await writeFile(outputPath, nixCode + "\n", "utf-8");
}
