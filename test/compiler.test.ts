import { describe, test } from "node:test";
import { compileToNix } from "../src/compiler";
import { existsSync } from "fs";
import { readFile, writeFile } from "fs/promises";

/**
 * Sluggifies a string to make it safe for use as a filename
 */
function sluggify(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/--+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Test helper that compiles TypeScript to Nix
 * - Writes input to test/examples/{name}.nix.ts
 * - Writes expected to test/examples/{name}.nix
 * - Compiles the input file
 * - Throws error if compilation output doesn't match expected
 * - Throws error if files exist with different content
 */
async function testFile(name: string, input: string, expected: string): Promise<void> {
  const slug = sluggify(name);
  const inputPath = `test/examples/${slug}.nix.ts`;
  const outputPath = `test/examples/${slug}.nix`;

  await asFixture(inputPath, input);
  await asFixture(outputPath, expected);

  // Compile the input file
  const compiledOutput = compileToNix(input, inputPath);

  // Verify compilation output matches expected
  if (compiledOutput !== expected) {
    throw new Error(
      `Compilation output does not match expected for ${name}!\n` +
      `Expected:\n${expected}\n` +
      `Got:\n${compiledOutput}`
    );
  }
}


async function asFixture(path: string , content: string) {
  if (existsSync(path)) {
    const existingContent = await readFile(path, "utf-8");
    if (existingContent !== content) {
      throw new Error(
        `File ${path} already exists with different content!\n` +
        `Expected:\n${content}\n` +
        `Found:\n${existingContent}`
      );
    }
  } else {
    await writeFile(path, content, "utf-8");
  }
}


describe("ts-to-nix compiler", () => {
  describe("simple string conversion", () => {
    test("converts a simple string export to nix", async () => {
      await testFile(
        "simple-string",
        'export default "hello world";\n',
        '"hello world"'
      );
    });
  });

  describe("array conversion", () => {
    test("converts a simple array export to nix", async () => {
      await testFile(
        "simple-array",
        'export default ["hello", "world", "foo"];\n',
        '[ "hello" "world" "foo" ]'
      );
    });

    test("converts nested arrays to nix", async () => {
      await testFile(
        "nested-array",
        'export default [["a", "b"], ["c", "d"]];\n',
        '[ [ "a" "b" ] [ "c" "d" ] ]'
      );
    });
  });

  describe("object literal conversion", () => {
    test("converts a simple object to nix attrset", async () => {
      await testFile(
        "simple-object",
        'export default { name: "foo", value: "bar" };\n',
        '{ name = "foo"; value = "bar"; }'
      );
    });

    test("converts nested objects to nix attrsets", async () => {
      await testFile(
        "nested-object",
        'export default { outer: { inner: "value" } };\n',
        '{ outer = { inner = "value"; }; }'
      );
    });

    test("converts objects with arrays to nix", async () => {
      await testFile(
        "object-with-array",
        'export default { items: ["a", "b", "c"] };\n',
        '{ items = [ "a" "b" "c" ]; }'
      );
    });

    test("converts arrays with objects to nix", async () => {
      await testFile(
        "array-with-objects",
        'export default [{ name: "first" }, { name: "second" }];\n',
        '[ { name = "first"; } { name = "second"; } ]'
      );
    });
  });
});
