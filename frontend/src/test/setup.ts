import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// Unmount after every test, so screens and live regions never pile up in the document.
afterEach(() => cleanup());
