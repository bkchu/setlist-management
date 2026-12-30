import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

type PageImage = { width: number; height: number; jpeg: Uint8Array };
type PixelBox = [left: number, top: number, right: number, bottom: number];
type FoundChord = {
  chord: string;
  box: PixelBox;
  erase: PixelBox[];
  isSure: boolean;
  /** What the page says, for a chord that was moved because the handwriting skipped it. */
  printed?: string;
};
type PageFindings = {
  kind: "chords" | "sheet_music" | "no_chords";
  key: string;
  chords: FoundChord[];
};
type ReaderOptions = {
  client?: Anthropic;
  model?: string;
  effort?: "low" | "medium" | "high";
  signal?: AbortSignal;
};

type ChartReader = {
  model: string;
  findChords: (page: PageImage) => Promise<{
    findings: PageFindings;
    usage: { inputTokens: number; outputTokens: number };
  }>;
};

const DEFAULT_MODEL = "claude-opus-5-6";
const DEFAULT_EFFORT = "medium";
const MAX_OUTPUT_TOKENS = 32_000;
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MAJOR_KEYS = ["C", "Db", "C#", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B"];
const MINOR_KEYS = ["Cm", "C#m", "Dm", "Ebm", "D#m", "Em", "Fm", "F#m", "Gm", "Abm", "G#m", "Am", "Bbm", "Bm"];

// A reading without news for 5 minutes counts as failed, so a slow answer has to fail before that to be reported.
const REQUEST_TIMEOUT_MS = 4 * 60 * 1000;

let testReader: ChartReader | undefined;

const INSTRUCTIONS = `You find the chords on a photo or screenshot of a worship song chart, so software can cover each one and write it in another key.

List every chord a musician would play, in reading order: down one column before starting the next. Include chords in intros, interludes, bar lines and margins, faint or dimmed ones, and handwritten ones. Skip lyrics, section names, tuning notes, app buttons, key pickers and repeat counts such as x2.

Give for each chord:
- "chord": the full name in plain text. Raised or small letters are part of the name: E with a raised m is "Em", B with a raised sus is "Bsus". Write sharps as # and flats as b. Leave out brackets around it.
- "box": [left, top, right, bottom] in pixels of this image, tight around where the chord is printed, raised letters included. A slash chord is one chord with one box.
- "erase": boxes for other ink that shows the same chord and must be covered too, such as the handwritten letter next to a printed chord. Usually empty.
- "sure": false when a person should check the chord.
- "printed": empty, except for a skipped chord as described below.

Handwriting wins. Many charts are printed in one key with new chords written over or beside the printed ones. A printed chord and the handwriting that replaces it are ONE entry: "chord" is what the handwriting says, "box" is the printed chord, and "erase" holds the handwriting. The new chord is not always the same distance from the printed one, so read what is written. Handwriting with no printed chord beside it is its own entry, boxed where it is written. A chord that is scribbled out with nothing written in its place is not played, so leave it out.

If the handwriting moved most of the chart to a new key but skipped a printed chord, move that chord the same distance as the rest, set "sure" to false, and give the name that is on the page in "printed".

"key" is the key the chords are in after all of that, judged from the chords and not from a title or label. Use a minor key only when the song clearly rests on its minor chord.

"kind" is "sheet_music" when the page has notes on a staff, even with chord names above it, "no_chords" when there are no chord names, and otherwise "chords". For the first two, leave "chords" empty.`;

const BOX_SCHEMA = { type: "array", items: { type: "integer" } };
const FINDINGS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "key", "chords"],
  properties: {
    kind: { type: "string", enum: ["chords", "sheet_music", "no_chords"] },
    key: { type: "string", enum: [...MAJOR_KEYS, ...MINOR_KEYS] },
    chords: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["chord", "box", "erase", "sure", "printed"],
        properties: {
          chord: { type: "string" },
          box: BOX_SCHEMA,
          erase: { type: "array", items: BOX_SCHEMA },
          sure: { type: "boolean" },
          printed: { type: "string" },
        },
      },
    },
  },
};

const boxSchema = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const findingsSchema = z.object({
  kind: z.enum(["chords", "sheet_music", "no_chords"]),
  key: z.string(),
  chords: z.array(
    z.object({
      chord: z.string(),
      box: boxSchema,
      erase: z.array(boxSchema),
      sure: z.boolean(),
      printed: z.string(),
    }),
  ),
});

/** Asks Claude where the chords are on one page. The page must already fit the model's image limit, or every box comes back shifted. */
async function findChords(
  page: PageImage,
  {
    client = new Anthropic(),
    model = DEFAULT_MODEL,
    effort = DEFAULT_EFFORT,
    signal,
  }: ReaderOptions = {},
): Promise<{ findings: PageFindings; message: Anthropic.Beta.BetaMessage }> {
  const message = await client.beta.messages
    .stream(
      {
        model,
        max_tokens: MAX_OUTPUT_TOKENS,
        system: INSTRUCTIONS,
        output_config: { effort, format: { type: "json_schema", schema: FINDINGS_SCHEMA } },
        // Haiku has no server-side fallback and rejects the parameter.
        ...(model.includes("haiku") ? {} : { betas: [FALLBACK_BETA], fallbacks: "default" as const }),
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: "image/jpeg",
                  data: Buffer.from(page.jpeg).toString("base64"),
                },
              },
              {
                type: "text",
                text: `This image is ${page.width} pixels wide and ${page.height} pixels tall. Find its chords.`,
              },
            ],
          },
        ],
      },
      { signal },
    )
    .finalMessage();

  if (message.stop_reason !== "end_turn") {
    throw new Error(`The chart reader stopped early: ${message.stop_reason}`);
  }

  const text = message.content.flatMap((block) => (block.type === "text" ? [block.text] : []));
  const parsed = findingsSchema.parse(JSON.parse(text.join("")));

  return {
    message,
    findings: {
      kind: parsed.kind,
      key: parsed.key,
      chords: parsed.chords.map(({ chord, box, erase, sure, printed }) => ({
        chord,
        box,
        erase,
        isSure: sure,
        ...(printed && printed !== chord ? { printed } : {}),
      })),
    },
  };
}

/** Returns what reads charts, or undefined when this server has no Anthropic key, so the rest of the app works without one. */
function getChartReader(): ChartReader | undefined {
  if (testReader) {
    return testReader;
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return undefined;
  }

  return {
    model: DEFAULT_MODEL,
    findChords: async (page) => {
      const client = new Anthropic({ maxRetries: 1 });
      const { findings, message } = await findChords(page, {
        client,
        // The client's own timeout ends once the answer starts, not once it is complete.
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      return {
        findings,
        usage: {
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
        },
      };
    },
  };
}

function setChartReaderForTests(reader: ChartReader | undefined) {
  testReader = reader;
}

export { findChords, getChartReader, setChartReaderForTests };
export type { ChartReader, FoundChord, PageFindings, PageImage, PixelBox, ReaderOptions };
