import ts from "typescript";
import { readFile, writeFile } from "fs/promises";

/**
 * Intermediate AST representation
 * This represents the subset of TypeScript/Nix features we support
 */

// Parameter patterns for function parameters
type NixParam =
  | { type: "param-identifier"; name: string }
  | { type: "param-destructure"; keys: string[] };

type NixExpr =
  | { type: "string"; value: string }
  | { type: "boolean"; value: boolean }
  | { type: "number"; value: number }
  | { type: "list"; elements: NixExpr[] }
  | { type: "attrset"; attrs: Record<string, NixExpr> }
  | { type: "function"; params: NixParam[]; body: NixExpr }
  | { type: "identifier"; name: string }
  | { type: "let"; bindings: Record<string, NixExpr>; body: NixExpr }
  | { type: "call"; func: NixExpr; args: NixExpr[] }
  | { type: "binop"; operator: string; left: NixExpr; right: NixExpr }
  | { type: "unop"; operator: string; operand: NixExpr }
  | { type: "conditional"; condition: NixExpr; thenExpr: NixExpr; elseExpr: NixExpr }
  | { type: "template"; parts: (string | NixExpr)[] };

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
  const intermediateAST = parseTS(sourceFile);

  // Generate Nix code from intermediate AST
  return generateNix(intermediateAST);
}

/**
 * Converts TypeScript AST to intermediate AST
 */
function parseTS(node: ts.Node): NixExpr {
  // Handle SourceFile
  if (ts.isSourceFile(node)) {
    // Collect variable declarations
    const bindings: Record<string, NixExpr> = {};
    let defaultExport: NixExpr | undefined;

    for (const statement of node.statements) {
      // Handle variable declarations (const/let)
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name)) {
            const varName = declaration.name.text;
            if (declaration.initializer) {
              bindings[varName] = parseTS(declaration.initializer);
            } else {
              throw new Error(`Variable ${varName} must have an initializer`);
            }
          } else {
            throw new Error("Destructuring in variable declarations not yet supported");
          }
        }
      }
      // Find the default export
      else if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
        defaultExport = parseTS(statement.expression);
      }
    }

    if (!defaultExport) {
      throw new Error("No default export found");
    }

    // If we have variable bindings, wrap the export in a let expression
    if (Object.keys(bindings).length > 0) {
      return { type: "let", bindings, body: defaultExport };
    }

    return defaultExport;
  }

  // Handle string literals
  if (ts.isStringLiteral(node)) {
    return { type: "string", value: node.text };
  }

  // Handle template literals (string interpolation)
  if (ts.isNoSubstitutionTemplateLiteral(node)) {
    // Template literal with no expressions: `hello` is just a string
    return { type: "string", value: node.text };
  }

  if (ts.isTemplateExpression(node)) {
    // Template literal with expressions: `Hello ${name}!`
    const parts: (string | NixExpr)[] = [];

    // Add the head (text before first ${})
    parts.push(node.head.text);

    // Process each template span
    for (const span of node.templateSpans) {
      // Add the expression
      parts.push(parseTS(span.expression));
      // Add the literal text after the expression
      parts.push(span.literal.text);
    }

    return { type: "template", parts };
  }

  // Handle boolean literals
  if (node.kind === ts.SyntaxKind.TrueKeyword) {
    return { type: "boolean", value: true };
  }
  if (node.kind === ts.SyntaxKind.FalseKeyword) {
    return { type: "boolean", value: false };
  }

  // Handle numeric literals
  if (ts.isNumericLiteral(node)) {
    return { type: "number", value: parseFloat(node.text) };
  }

  // Handle array literals
  if (ts.isArrayLiteralExpression(node)) {
    const elements = node.elements.map(elem => parseTS(elem));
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
        attrs[key] = parseTS(property.initializer);
      } else {
        throw new Error(`Unsupported property kind: ${ts.SyntaxKind[property.kind]}`);
      }
    }
    return { type: "attrset", attrs };
  }

  // Handle arrow functions
  if (ts.isArrowFunction(node)) {
    // Extract parameters (identifiers or destructuring patterns)
    const params: NixParam[] = [];
    for (const param of node.parameters) {
      if (ts.isIdentifier(param.name)) {
        // Simple identifier parameter: x
        params.push({ type: "param-identifier", name: param.name.text });
      } else if (ts.isObjectBindingPattern(param.name)) {
        // Object destructuring parameter: { a, b }
        const keys: string[] = [];
        for (const element of param.name.elements) {
          if (ts.isBindingElement(element)) {
            if (ts.isIdentifier(element.name)) {
              keys.push(element.name.text);
            } else {
              throw new Error(`Nested destructuring not supported: ${ts.SyntaxKind[element.name.kind]}`);
            }
          }
        }
        params.push({ type: "param-destructure", keys });
      } else {
        throw new Error(`Unsupported parameter pattern: ${ts.SyntaxKind[param.name.kind]}`);
      }
    }

    // Convert function body
    let body: NixExpr;
    if (ts.isBlock(node.body)) {
      // For block bodies, we need to handle return statements
      // For now, we'll look for a single return statement
      const statements = node.body.statements;
      if (statements.length === 1 && ts.isReturnStatement(statements[0])) {
        if (statements[0].expression) {
          body = parseTS(statements[0].expression);
        } else {
          throw new Error("Return statement without expression not supported");
        }
      } else {
        throw new Error("Only single return statement blocks are supported");
      }
    } else {
      // Expression body
      body = parseTS(node.body);
    }

    return { type: "function", params, body };
  }

  // Handle identifiers (variable references)
  if (ts.isIdentifier(node)) {
    return { type: "identifier", name: node.text };
  }

  // Handle parenthesized expressions
  if (ts.isParenthesizedExpression(node)) {
    return parseTS(node.expression);
  }

  // Handle function calls
  if (ts.isCallExpression(node)) {
    const func = parseTS(node.expression);
    const args = node.arguments.map(arg => parseTS(arg));
    return { type: "call", func, args };
  }

  // Handle binary expressions (operators)
  if (ts.isBinaryExpression(node)) {
    const left = parseTS(node.left);
    const right = parseTS(node.right);

    // Map TypeScript operators to Nix operators
    const operatorMap: Record<number, string> = {
      [ts.SyntaxKind.PlusToken]: "+",
      [ts.SyntaxKind.MinusToken]: "-",
      [ts.SyntaxKind.AsteriskToken]: "*",
      [ts.SyntaxKind.SlashToken]: "/",
      [ts.SyntaxKind.EqualsEqualsToken]: "==",
      [ts.SyntaxKind.EqualsEqualsEqualsToken]: "==",
      [ts.SyntaxKind.ExclamationEqualsToken]: "!=",
      [ts.SyntaxKind.ExclamationEqualsEqualsToken]: "!=",
      [ts.SyntaxKind.LessThanToken]: "<",
      [ts.SyntaxKind.LessThanEqualsToken]: "<=",
      [ts.SyntaxKind.GreaterThanToken]: ">",
      [ts.SyntaxKind.GreaterThanEqualsToken]: ">=",
      [ts.SyntaxKind.AmpersandAmpersandToken]: "&&",
      [ts.SyntaxKind.BarBarToken]: "||",
    };

    const operator = operatorMap[node.operatorToken.kind];
    if (!operator) {
      throw new Error(`Unsupported binary operator: ${ts.SyntaxKind[node.operatorToken.kind]}`);
    }

    return { type: "binop", operator, left, right };
  }

  // Handle unary expressions
  if (ts.isPrefixUnaryExpression(node)) {
    const operand = parseTS(node.operand);

    const operatorMap: Record<number, string> = {
      [ts.SyntaxKind.ExclamationToken]: "!",
      [ts.SyntaxKind.MinusToken]: "-",
    };

    const operator = operatorMap[node.operator];
    if (!operator) {
      throw new Error(`Unsupported unary operator: ${ts.SyntaxKind[node.operator]}`);
    }

    return { type: "unop", operator, operand };
  }

  // Handle conditional expressions (ternary)
  if (ts.isConditionalExpression(node)) {
    const condition = parseTS(node.condition);
    const thenExpr = parseTS(node.whenTrue);
    const elseExpr = parseTS(node.whenFalse);
    return { type: "conditional", condition, thenExpr, elseExpr };
  }

  throw new Error(`Unsupported node kind: ${ts.SyntaxKind[node.kind]}`);
}

/**
 * Generates Nix code from intermediate AST
 */
function generateNix(expr: NixExpr, indent: string = ""): string {
  switch (expr.type) {
    case "string":
      return `"${expr.value}"`;

    case "boolean":
      return expr.value ? "true" : "false";

    case "list":
      if (expr.elements.length === 0) {
        return "[ ]";
      }

      // Always use multi-line format with proper indentation
      const listIndent = indent + "  ";
      const elements = expr.elements.map(elem =>
        listIndent + generateNix(elem, listIndent)
      );
      return `[\n${elements.join("\n")}\n${indent}]`;

    case "attrset":
      if (Object.keys(expr.attrs).length === 0) {
        return "{ }";
      }

      const attrIndent = indent + "  ";
      const attrs = Object.entries(expr.attrs).map(([key, value]) => {
        // Quote the key if it contains special characters or is a Nix keyword
        const quotedKey = /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(key) ? key : `"${key}"`;
        return `${attrIndent}${quotedKey} = ${generateNix(value, attrIndent)};`;
      });
      return `{\n${attrs.join("\n")}\n${indent}}`;

    case "function":
      // Nix functions are curried, so we chain them: x: y: body
      // For zero parameters, this shouldn't happen in practice
      if (expr.params.length === 0) {
        throw new Error("Functions must have at least one parameter");
      }

      // Generate parameter patterns
      const nixParams = expr.params.map(param => {
        if (param.type === "param-identifier") {
          return param.name;
        } else if (param.type === "param-destructure") {
          // Nix attrset pattern: { a, b, c }
          return `{ ${param.keys.join(", ")} }`;
        } else {
          throw new Error(`Unsupported parameter type: ${(param as any).type}`);
        }
      }).join(": ");

      const nixBody = generateNix(expr.body, indent);
      return `${nixParams}: ${nixBody}`;

    case "identifier":
      return expr.name;

    case "let":
      // Generate let bindings
      const letIndent = indent + "  ";
      const bindingLines = Object.entries(expr.bindings).map(([name, value]) => {
        return `${letIndent}${name} = ${generateNix(value, letIndent)};`;
      });

      // Generate body
      const bodyStr = generateNix(expr.body, indent);

      return `let\n${bindingLines.join("\n")}\n${indent}in ${bodyStr}`;

    case "number":
      // Convert number to string, ensuring it looks like a number in Nix
      return expr.value.toString();

    case "call":
      // Nix function application is left-associative: f a b means (f a) b
      // For multiple arguments, we need to chain applications
      let result = generateNix(expr.func, indent);

      // Wrap function in parens if it's complex (not just an identifier)
      if (expr.func.type !== "identifier" && expr.func.type !== "call") {
        result = `(${result})`;
      }

      for (const arg of expr.args) {
        const argStr = generateNix(arg, indent);
        // Wrap argument in parens if it's complex
        const needsParens =
          arg.type !== "identifier" &&
          arg.type !== "string" &&
          arg.type !== "number" &&
          arg.type !== "boolean" &&
          arg.type !== "list" &&
          arg.type !== "attrset";

        result += ` ${needsParens ? `(${argStr})` : argStr}`;
      }

      return result;

    case "binop":
      // Generate binary operation
      const leftStr = generateNix(expr.left, indent);
      const rightStr = generateNix(expr.right, indent);

      // Determine if we need parentheses for operands
      const needsLeftParens = expr.left.type === "binop" || expr.left.type === "conditional";
      const needsRightParens = expr.right.type === "binop" || expr.right.type === "conditional";

      const leftExpr = needsLeftParens ? `(${leftStr})` : leftStr;
      const rightExpr = needsRightParens ? `(${rightStr})` : rightStr;

      return `${leftExpr} ${expr.operator} ${rightExpr}`;

    case "unop":
      // Generate unary operation
      const operandStr = generateNix(expr.operand, indent);
      const needsOperandParens =
        expr.operand.type === "binop" ||
        expr.operand.type === "unop" ||
        expr.operand.type === "conditional";

      const operandExpr = needsOperandParens ? `(${operandStr})` : operandStr;
      return `${expr.operator}${operandExpr}`;

    case "conditional":
      // Generate if-then-else expression
      const condStr = generateNix(expr.condition, indent);
      const thenStr = generateNix(expr.thenExpr, indent);
      const elseStr = generateNix(expr.elseExpr, indent);

      return `if ${condStr} then ${thenStr} else ${elseStr}`;

    case "template":
      // Generate string interpolation
      let templateResult = '"';

      for (const part of expr.parts) {
        if (typeof part === "string") {
          // Escape special characters in string literals
          const escaped = part
            .replace(/\\/g, "\\\\")   // Escape backslashes
            .replace(/"/g, '\\"')      // Escape quotes
            .replace(/\$/g, "\\$");    // Escape dollar signs

          templateResult += escaped;
        } else {
          // Add interpolated expression
          const partStr = generateNix(part, indent);
          templateResult += `\${${partStr}}`;
        }
      }

      templateResult += '"';
      return templateResult;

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
