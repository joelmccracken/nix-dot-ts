import { describe, test, expect } from "bun:test";
import { compileToNix, compileFileToNix } from "../src/compiler";
import { unlinkSync, existsSync } from "fs";

describe("ts-to-nix compiler", () => {
  describe("simple string conversion", () => {
    test("converts a simple string export to nix", () => {
      const input = 'export default "hello world";';
      const output = compileToNix(input);
      expect(output).toBe('"hello world"');
    });

    test("compiles simple-string.nix.ts to simple-string.nix", async () => {
      const inputPath = "test/examples/simple-string.nix.ts";
      const outputPath = "test/examples/simple-string.nix";

      // Clean up any existing output file
      if (existsSync(outputPath)) {
        unlinkSync(outputPath);
      }

      // Compile the file
      await compileFileToNix(inputPath, outputPath);

      // Read and verify the output
      const output = await Bun.file(outputPath).text();
      expect(output).toBe('"hello world"\n');

      // Clean up
      unlinkSync(outputPath);
    });
  });

  describe("array conversion", () => {
    test("converts a simple array export to nix", () => {
      const input = 'export default ["hello", "world", "foo"];';
      const output = compileToNix(input);
      expect(output).toBe('[ "hello" "world" "foo" ]');
    });

    test("converts nested arrays to nix", () => {
      const input = 'export default [["a", "b"], ["c", "d"]];';
      const output = compileToNix(input);
      expect(output).toBe('[ [ "a" "b" ] [ "c" "d" ] ]');
    });

    test("compiles simple-array.nix.ts to simple-array.nix", async () => {
      const inputPath = "test/examples/simple-array.nix.ts";
      const outputPath = "test/examples/simple-array.nix";

      // Clean up any existing output file
      if (existsSync(outputPath)) {
        unlinkSync(outputPath);
      }

      // Compile the file
      await compileFileToNix(inputPath, outputPath);

      // Read and verify the output
      const output = await Bun.file(outputPath).text();
      expect(output).toBe('[ "hello" "world" "foo" ]\n');

      // Clean up
      unlinkSync(outputPath);
    });

    test("compiles nested-array.nix.ts to nested-array.nix", async () => {
      const inputPath = "test/examples/nested-array.nix.ts";
      const outputPath = "test/examples/nested-array.nix";

      // Clean up any existing output file
      if (existsSync(outputPath)) {
        unlinkSync(outputPath);
      }

      // Compile the file
      await compileFileToNix(inputPath, outputPath);

      // Read and verify the output
      const output = await Bun.file(outputPath).text();
      expect(output).toBe('[ [ "a" "b" ] [ "c" "d" ] ]\n');

      // Clean up
      unlinkSync(outputPath);
    });
  });
});
