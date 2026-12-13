import { execFileSync } from "node:child_process";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { PHP_BINARY } from "../env";

test("custom materials preserve units, free rows and cent rounding in project documents", () => {
  expect(execFileSync(PHP_BINARY, [path.join(__dirname, "../setup/custom-material-pdf.php")], { encoding: "utf8" }))
    .toContain("Custom material PDF checks passed");
});
