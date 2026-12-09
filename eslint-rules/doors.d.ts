import type { ESLint } from "eslint";

export type Door = {
  name: string;
  allowIn: string[];
  message: string;
  module?: (to: string) => boolean;
  global?: string[];
  selector?: string;
};

export const DOORS: Door[];
declare const plugin: ESLint.Plugin;
export default plugin;
