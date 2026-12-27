import { describe, expect, it } from "vitest";
import { parseWebWaageText } from "./webwaage";

const AUSGANG = `
Wiegeschein Ausgang
Belegnummer: 3351                                                           Vorgangs Nr.: 3611
                                                                   Vorgang Datum/Uhrzeit: 17.07.2026 07:01:58
Kontrakt Nr.:                                                       Schlag: Hofverwaltung Reimers GbR
Kunde/Lieferant:                                                        Artikel: 8
                                                                                 Wintergerste
          Nummer:         52
            Name:         Team Agrar
                          HaGe
Spediteur:                                                              Fahrzeug: OH-MH 1851
            Name:         Team Agrar
  1. Wägung: 17.07.2026 07:02:15                         1          7438                         13.20 t
  2. Wägung: 17.07.2026 08:15:49                         1          7439                         39.30 t
                                                                                   Netto:        26.10 tE
  Infotext:
Dokument ID: 10048
`;

describe("webwaage parser", () => {
  it("liest Richtung, Artikel, Netto und Dokument-ID aus einem Wiegeschein", () => {
    const parsed = parseWebWaageText(AUSGANG, {
      filename: "WebWaage_3611_10048.pdf",
      path: "/Wiegenoten/WebWaage_3611_10048.pdf",
    });
    expect(parsed.direction).toBe("ausgang");
    expect(parsed.article_name).toBe("Wintergerste");
    expect(parsed.article_number).toBe("8");
    expect(parsed.net_weight_t).toBe(26.1);
    expect(parsed.belegnummer).toBe("3351");
    expect(parsed.vorgangs_nr).toBe("3611");
    expect(parsed.dokument_id).toBe("10048");
    expect(parsed.vehicle).toBe("OH-MH 1851");
    expect(parsed.customer_supplier).toBe("Team Agrar / HaGe");
    expect(parsed.occurred_at).toBe("2026-07-17T05:01:58.000Z");
  });
});
