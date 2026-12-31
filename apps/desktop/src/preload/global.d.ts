import type { ParrotApi } from "./index";

declare global {
  interface Window {
    parrot: ParrotApi;
  }
}

export {};
