import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { compile, discoverStlibs, findBundledLibsDir, findRuntimeIncludeDir } from "strucpp/node";

const [program, output] = process.argv.slice(2);
const source = readFileSync("station.st", "utf8") + readFileSync(`${program}.st`, "utf8");
const md5 = createHash("md5").update(source).digest("hex");
const result = compile(source, {
  md5,
  headerFileName: "generated.hpp",
  libraries: discoverStlibs(findBundledLibsDir()),
});

if (!result.success) {
  console.error(result.errors);
  process.exit(1);
}

mkdirSync(`${output}/strucpp_runtime`, { recursive: true });
writeFileSync(`${output}/generated.hpp`, result.headerCode);
writeFileSync(`${output}/generated.cpp`, result.cppCode);
writeFileSync(`${output}/generated_debug.cpp`, result.debugTableCpp);
writeFileSync(`${output}/defines.h`, `#define PROGRAM_MD5 "${md5}"\n`);
cpSync(findRuntimeIncludeDir(), `${output}/strucpp_runtime/include`, { recursive: true });
