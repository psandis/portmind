import os from "node:os";
import path from "node:path";

/** Expands a leading ~ to the user's home directory, for paths given in the config. */
export function expandHome(filePath: string): string {
  return filePath === "~" || filePath.startsWith("~/")
    ? path.join(os.homedir(), filePath.slice(1))
    : filePath;
}
