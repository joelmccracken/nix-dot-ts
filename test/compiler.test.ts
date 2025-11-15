import { describe, test } from "node:test";
import { compileToNix } from "../src/compiler";
import { existsSync } from "fs";
import { readFile, writeFile } from "fs/promises";
import dedent from "dedent";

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
        dedent`
          [
            "hello"
            "world"
            "foo"
          ]
        `
      );
    });

    test("converts nested arrays to nix", async () => {
      await testFile(
        "nested-array",
        'export default [["a", "b"], ["c", "d"]];\n',
        dedent`
          [
            [
              "a"
              "b"
            ]
            [
              "c"
              "d"
            ]
          ]
        `
      );
    });
  });

  describe("object literal conversion", () => {
    test("converts a simple object to nix attrset", async () => {
      await testFile(
        "simple-object",
        'export default { name: "foo", value: "bar" };\n',
        dedent`
          {
            name = "foo";
            value = "bar";
          }
        `
      );
    });

    test("converts nested objects to nix attrsets", async () => {
      await testFile(
        "nested-object",
        'export default { outer: { inner: "value" } };\n',
        dedent`
          {
            outer = {
              inner = "value";
            };
          }
        `
      );
    });

    test("converts objects with arrays to nix", async () => {
      await testFile(
        "object-with-array",
        'export default { items: ["a", "b", "c"] };\n',
        dedent`
          {
            items = [
              "a"
              "b"
              "c"
            ];
          }
        `
      );
    });

    test("converts arrays with objects to nix", async () => {
      await testFile(
        "array-with-objects",
        'export default [{ name: "first" }, { name: "second" }];\n',
        dedent`
          [
            {
              name = "first";
            }
            {
              name = "second";
            }
          ]
        `
      );
    });
  });

  describe("arrow function conversion", () => {
    test("converts single parameter arrow function to nix", async () => {
      await testFile(
        "simple-arrow-function",
        'export default (x) => x;\n',
        'x: x'
      );
    });

    test("converts multi-parameter arrow function to nix", async () => {
      await testFile(
        "multi-param-arrow-function",
        'export default (x, y) => y;\n',
        'x: y: y'
      );
    });

    test("converts arrow function with string body to nix", async () => {
      await testFile(
        "arrow-function-string-body",
        'export default (name) => "hello";\n',
        'name: "hello"'
      );
    });

    test("converts arrow function with object body to nix", async () => {
      await testFile(
        "arrow-function-object-body",
        'export default (x) => ({ value: x });\n',
        dedent`
          x: {
            value = x;
          }
        `
      );
    });

    test("converts arrow function with block body to nix", async () => {
      await testFile(
        "arrow-function-block-body",
        'export default (x) => { return "result"; };\n',
        'x: "result"'
      );
    });

    test("converts nested arrow functions to nix", async () => {
      await testFile(
        "nested-arrow-functions",
        'export default (x) => (y) => y;\n',
        'x: y: y'
      );
    });
  });

  describe("variable declarations", () => {
    test("converts simple variable declaration to let binding", async () => {
      await testFile(
        "variable-simple",
        dedent`
          const greeting = "hello";
          export default greeting;
        `,
        dedent`
          let
            greeting = "hello";
          in greeting
        `
      );
    });

    test("converts variable with identifier reference to let binding", async () => {
      await testFile(
        "variable-with-reference",
        dedent`
          const name = "world";
          export default name;
        `,
        dedent`
          let
            name = "world";
          in name
        `
      );
    });

    test("converts multiple variables to let binding", async () => {
      await testFile(
        "variable-multiple",
        dedent`
          const x = "foo";
          const y = "bar";
          export default y;
        `,
        dedent`
          let
            x = "foo";
            y = "bar";
          in y
        `
      );
    });

    test("converts variable with object to let binding", async () => {
      await testFile(
        "variable-with-object",
        dedent`
          const config = { name: "app", version: "1.0" };
          export default config;
        `,
        dedent`
          let
            config = {
              name = "app";
              version = "1.0";
            };
          in config
        `
      );
    });

    test("converts variable with array to let binding", async () => {
      await testFile(
        "variable-with-array",
        dedent`
          const items = ["a", "b", "c"];
          export default items;
        `,
        dedent`
          let
            items = [
              "a"
              "b"
              "c"
            ];
          in items
        `
      );
    });
  });

  describe("parameter destructuring", () => {
    test("converts object destructuring parameter to nix", async () => {
      await testFile(
        "destructure-simple",
        'export default ({ x, y }) => x;\n',
        '{ x, y }: x'
      );
    });

    test("converts destructuring with single key to nix", async () => {
      await testFile(
        "destructure-single-key",
        'export default ({ name }) => name;\n',
        '{ name }: name'
      );
    });

    test("converts multiple destructured parameters to nix", async () => {
      await testFile(
        "destructure-multiple-params",
        'export default ({ a, b }, { c, d }) => a;\n',
        '{ a, b }: { c, d }: a'
      );
    });

    test("converts mixed identifier and destructured parameters to nix", async () => {
      await testFile(
        "destructure-mixed-params",
        'export default (x, { y, z }) => y;\n',
        'x: { y, z }: y'
      );
    });

    test("converts destructuring with object body to nix", async () => {
      await testFile(
        "destructure-object-body",
        'export default ({ x, y }) => ({ sum: x });\n',
        dedent`
          { x, y }: {
            sum = x;
          }
        `
      );
    });

    test("converts destructuring in nested functions to nix", async () => {
      await testFile(
        "destructure-nested",
        'export default ({ a }) => ({ b }) => b;\n',
        '{ a }: { b }: b'
      );
    });
  });
});

test('test a full nix flake example', async () => {
  await testFile(
    "full flake example",
    dedent`
      // TypeScript file with export default
      export default {
          description: "A very basic flake",

          inputs: {
              haskellNix: {
                  url:  "github:input-output-hk/haskell.nix"
              },
              nixpkgs: {
                  follows: "haskellNix/nixpkgs-unstable"
          } ,
          flakeUtils: {
              url:  "github:numtide/flake-utils"
          }
      },

      outputs: ({haskellNix, nixpkgs, flakeUtils}) =>
          ({ someValue: "yess please!"}),


      nixConfig : {
          "extra-substituters": [
              "https://cache.iog.io",
              "https://cache.zw3rk.com"
          ],
          "extra-trusted-public-keys" : [
              "hydra.iohk.io:f/Ea+s+dFdN+3Y/G+FDgSq+a5NEWhJGzdjvKNGv0/EQ=",
              "loony-tools:pr9m4BkM/5/eSTZlkQyRt57Jz7OMBxNSUiMC4FkcNfk="
          ],
          "allow-import-from-derivation": true
      }
    }`,
  dedent`
    {
      description = "A very basic flake";
      inputs = {
        haskellNix = {
          url = "github:input-output-hk/haskell.nix";
        };
        nixpkgs = {
          follows = "haskellNix/nixpkgs-unstable";
        };
        flakeUtils = {
          url = "github:numtide/flake-utils";
        };
      };
      outputs = { haskellNix, nixpkgs, flakeUtils }: {
        someValue = "yess please!";
      };
      nixConfig = {
        extra-substituters = [
          "https://cache.iog.io"
          "https://cache.zw3rk.com"
        ];
        extra-trusted-public-keys = [
          "hydra.iohk.io:f/Ea+s+dFdN+3Y/G+FDgSq+a5NEWhJGzdjvKNGv0/EQ="
          "loony-tools:pr9m4BkM/5/eSTZlkQyRt57Jz7OMBxNSUiMC4FkcNfk="
        ];
        allow-import-from-derivation = true;
      };
    }
  `
  );
});
