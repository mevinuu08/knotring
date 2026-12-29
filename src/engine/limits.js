// Every number that protects us from a hostile file is here.
export const LIMITS = {
  packageBytes: 400 * 1024 * 1024, // the .crx/.xpi/.zip itself
  files: 40_000, // entries in one package
  fileBytes: 80 * 1024 * 1024, // one file after unpacking
  totalBytes: 700 * 1024 * 1024, // all files after unpacking
  nameBytes: 1024,
  scriptBytes: 24 * 1024 * 1024, // larger scripts are searched as text, not fully read
  jsonBytes: 60 * 1024 * 1024,
  factsPerFile: 4000,
  folderDepth: 40,
};
export class PackageError extends Error {
  constructor(message) { super(message); this.name = 'PackageError'; }
}
