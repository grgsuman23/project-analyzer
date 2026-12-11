import test from "node:test";
import assert from "node:assert/strict";
import { extractFields, salientLines } from "../assets/js/extract.js";

// Shape of https://doodhpokharichepe.com.np/dudh-pokhari-projects/doodh-pokhari-chepe-hydro-power/ as fetched
const row = (k, v) => ` ${k} \n :\n ${v} \n`;
const PAGE = `Doodhpokhari Chepe Hydropower Public Limited (DPCHPL) is a 11 MW Run of River (RoR) type of project located at Ajirkot Rural Municipality and Doodhpokhari Rural Municipality of Gorkha and Lamjung district.
 The project consists Intake, Bed sluice chamber, Gravel trap, Approach conduit, Desander, Headrace Pipe, Surge tank, Penstock pipe, powerhouse and a tailrace canal.
 SALIENT FEATURES OF THE PROJECT
 1. General
` + row("Project Name", "Doodhpokhari Chepe Hydropower Project") + row("Type of scheme", "RoR") + row("Name of River", "Chepe Khola") + row("District/Province", "Gorkha and Lamjung") + `
 3. Hydrology
` + row("Design Discharge", "1.50 m 3 /s") + `
 7. Approach Pipe
` + row("Shape", "Circular Steel Pipe") + row("Length", "485.00 m") + `
 10. Headrace Pipe
` + row("Type", "High strength structural steel") + row("Length", "2024 m") + row("Diameter", "1.10 m(357m), 1.05 m(831m) and 1.00 m(836m)") + `
 11. Surge tank
` + row("Diameter", "1.50 m") + row("Length", "85.00 m") + `
 12. Penstock
` + row("Material", "High strength structural steel") + row("Length", "2672 m") + `
 15. Turbine
` + row("Type", "Horizontal Pelton") + row("Net Head", "847.07 m") + `
 19. Transmission Line
` + row("Voltage Level", "33 KV single circuit line") + row("Length", "22 km Approx.") + row("Evacuation substation", "Kirtipur Substation") + `
 20. Power and Energy
` + row("Gross Head", "883 m") + row("Net Head", "847.07 m") + row("Installed Capacity", "11 MW") + row("Dry season energy", "23.90 GWh") + row("Wet season energy", "45.44 GWh") + row("Total energy", "69.34 GWh") + `
 22. Project Evaluation
` + row("Project cost without IDC", "NRs 2,005,801,531.00") + row("Project cost with IDC", "NRs 2,183,301,531.00") + `
 Transmission Line: Nearly complete.`;

test("salient-features rows are flattened with their section names", () => {
  const l = salientLines(PAGE);
  assert.ok(l.includes("Headrace Pipe Length: 2024 m"));
  assert.ok(l.includes("Penstock Length: 2672 m"));
  assert.ok(l.includes("Transmission Line Length: 22 km Approx."));
});

test("reads a salient-features table (Doodhpokhari Chepe format)", () => {
  const f = extractFields(PAGE, "site");
  const v = (k) => f[k]?.value;
  assert.equal(v("headraceKm"), 2.02);
  assert.equal(v("headraceType"), "pipe");
  assert.equal(v("penstockKm"), 2.67);
  assert.equal(v("txLineKm"), 22);
  assert.equal(v("substation"), "Kirtipur");
  assert.equal(v("grossHead"), 883);
  assert.equal(v("netHead"), 847.07);
  assert.equal(v("designDischarge"), 1.5);
  assert.equal(v("mw"), 11);
  assert.equal(v("dryGWh"), 23.9);
  assert.equal(v("energyGWh"), 69.34);
  assert.equal(v("costCr"), 218.33);
  assert.equal(v("type"), "ROR");
  assert.equal(v("river"), "Chepe Khola");
});
