const { collapseDuplicateSpdxIds, duplicateSpdxIds } = require("../scripts/sbom-collapse.cjs");

function pkg(overrides = {}) {
  return {
    name: "content-type",
    SPDXID: "SPDXRef-Package-content-type-2.1.0",
    versionInfo: "2.1.0",
    packageFileName: "node_modules/content-type",
    downloadLocation: "https://registry.npmjs.org/content-type/-/content-type-2.1.0.tgz",
    checksums: [{ algorithm: "SHA512", checksumValue: "abc" }],
    ...overrides,
  };
}

describe("collapseDuplicateSpdxIds", () => {
  it("collapses the same version vendored at several paths into one record", () => {
    const collapsed = collapseDuplicateSpdxIds([
      pkg({ packageFileName: "node_modules/body-parser/node_modules/content-type" }),
      pkg({ packageFileName: "node_modules/negotiator/node_modules/content-type" }),
      pkg({ packageFileName: "node_modules/type-is/node_modules/content-type" }),
    ]);

    expect(collapsed).toHaveLength(1);
    expect(collapsed[0].versionInfo).toBe("2.1.0");
  });

  it("drops the path once several paths share a record, rather than keeping one arbitrarily", () => {
    const collapsed = collapseDuplicateSpdxIds([
      pkg({ packageFileName: "node_modules/body-parser/node_modules/content-type" }),
      pkg({ packageFileName: "node_modules/negotiator/node_modules/content-type" }),
    ]);

    expect(collapsed[0]).not.toHaveProperty("packageFileName");
  });

  it("keeps a record whose path is unambiguous", () => {
    const collapsed = collapseDuplicateSpdxIds([pkg({ SPDXID: "SPDXRef-Package-zod-4.6.7", name: "zod" })]);

    expect(collapsed[0].packageFileName).toBe("node_modules/content-type");
  });

  it("leaves distinct versions of one name alone", () => {
    const collapsed = collapseDuplicateSpdxIds([
      pkg({ SPDXID: "SPDXRef-Package-content-type-1.0.5", versionInfo: "1.0.5" }),
      pkg({ SPDXID: "SPDXRef-Package-content-type-2.1.0", versionInfo: "2.1.0" }),
    ]);

    expect(collapsed.map((entry) => entry.versionInfo)).toEqual(["1.0.5", "2.1.0"]);
  });

  it("refuses to merge records that disagree on anything but their path", () => {
    expect(() =>
      collapseDuplicateSpdxIds([
        pkg(),
        pkg({ checksums: [{ algorithm: "SHA512", checksumValue: "different" }] }),
      ]),
    ).toThrow(/checksums/);
  });

  it("refuses to merge records that disagree on version", () => {
    expect(() => collapseDuplicateSpdxIds([pkg(), pkg({ versionInfo: "2.2.0" })])).toThrow(/versionInfo/);
  });

  it("preserves order so the document reads the same either side of a collapse", () => {
    const collapsed = collapseDuplicateSpdxIds([
      pkg({ SPDXID: "SPDXRef-Package-a-1.0.0", name: "a" }),
      pkg({ SPDXID: "SPDXRef-Package-b-1.0.0", name: "b" }),
      pkg({ SPDXID: "SPDXRef-Package-a-1.0.0", name: "a", packageFileName: "node_modules/x/node_modules/a" }),
      pkg({ SPDXID: "SPDXRef-Package-c-1.0.0", name: "c" }),
    ]);

    expect(collapsed.map((entry) => entry.name)).toEqual(["a", "b", "c"]);
  });
});

describe("duplicateSpdxIds", () => {
  it("reports an identifier used more than once", () => {
    expect(duplicateSpdxIds([pkg(), pkg()])).toEqual(["SPDXRef-Package-content-type-2.1.0"]);
  });

  it("reports nothing for the collapsed output", () => {
    const collapsed = collapseDuplicateSpdxIds([pkg(), pkg({ packageFileName: "node_modules/x/node_modules/content-type" })]);

    expect(duplicateSpdxIds(collapsed)).toEqual([]);
  });
});
