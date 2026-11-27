import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  aiDataSchemas,
  validateAiOutput,
  type AiOutputContext,
} from "@/lib/intelligence/output";
import type { AiJobType } from "@/types/intelligence";
import type { PreparedAiDocument } from "@/lib/intelligence/documents";
export interface GeminiInput {
  jobType: AiJobType;
  modelName: string;
  prompt: { systemPrompt: string; userPromptTemplate: string };
  input: Record<string, unknown>;
  documents: PreparedAiDocument[];
  context: AiOutputContext;
}
export interface GeminiOutput {
  output: {
    confidence: number;
    summary: string;
    data: Record<string, unknown>;
  };
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
}
const BASE = "https://generativelanguage.googleapis.com",
  MAX_RESPONSE = 2_000_000;
const unavailable = () =>
  new AppError(
    "AI_PROCESSING_FAILED",
    "AI processing is unavailable. Retry later or continue with manual review.",
    503,
  );
async function json(response: Response): Promise<unknown> {
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get("content-length")) > MAX_RESPONSE
  )
    throw unavailable();
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE) {
        await reader.cancel();
        throw unavailable();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    result.set(c, offset);
    offset += c.length;
  }
  try {
    return JSON.parse(new TextDecoder().decode(result));
  } catch {
    throw unavailable();
  }
}
function trustedUrl(value: string) {
  const url = new URL(value);
  if (url.origin !== BASE || url.username || url.password) throw unavailable();
  return url.toString();
}
const provider = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.literal("STOP"),
        content: z.object({
          parts: z
            .array(
              z.object({
                text: z.string().optional(),
                thought: z.boolean().optional(),
              }),
            )
            .max(100),
        }),
      }),
    )
    .length(1),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
      totalTokenCount: z.number().optional(),
    })
    .optional(),
});
const fileSchema = z.object({
  name: z.string().regex(/^files\/[A-Za-z0-9_-]+$/),
  uri: z.string(),
  state: z.enum(["ACTIVE", "PROCESSING", "FAILED"]).optional(),
});
/** Provider transport is injectable only through server/test code, never browser inputs or environment mock flags. */
export class GeminiProvider {
  constructor(
    private readonly apiKey: string,
    private readonly transport: typeof fetch = fetch,
  ) {}
  private async request(url: string, init: RequestInit, deadline: number) {
    if (Date.now() >= deadline) throw unavailable();
    return this.transport(trustedUrl(url), {
      ...init,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(Math.min(45000, deadline - Date.now())),
      headers: { ...init.headers, "x-goog-api-key": this.apiKey },
    });
  }
  private async upload(doc: PreparedAiDocument, deadline: number) {
    const start = await this.request(
      `${BASE}/upload/v1beta/files`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Upload-Protocol": "resumable",
          "X-Goog-Upload-Command": "start",
          "X-Goog-Upload-Header-Content-Length": String(doc.bytes.byteLength),
          "X-Goog-Upload-Header-Content-Type": doc.version.mimeType,
        },
        body: JSON.stringify({ file: { display_name: doc.version.fileName } }),
      },
      deadline,
    );
    if (!start.ok) throw unavailable();
    const uploadUrl = trustedUrl(start.headers.get("x-goog-upload-url") ?? "");
    const uploaded = z
      .object({ file: fileSchema })
      .parse(
        await json(
          await this.request(
            uploadUrl,
            {
              method: "POST",
              headers: {
                "Content-Type": doc.version.mimeType,
                "X-Goog-Upload-Offset": "0",
                "X-Goog-Upload-Command": "upload, finalize",
              },
              body: new Blob([new Uint8Array(doc.bytes).buffer]),
            },
            deadline,
          ),
        ),
      );
    let file = uploaded.file;
    try {
      trustedUrl(file.uri);
      for (let count = 0; file.state === "PROCESSING" && count < 90; count++) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        file = fileSchema.parse(
          await json(
            await this.request(
              `${BASE}/v1beta/${file.name}`,
              { method: "GET" },
              deadline,
            ),
          ),
        );
      }
      if (file.state && file.state !== "ACTIVE") throw unavailable();
      return file;
    } catch (error) {
      await this.remove(file.name);
      throw error;
    }
  }
  private async remove(name: string) {
    await this.request(
      `${BASE}/v1beta/${name}`,
      { method: "DELETE" },
      Date.now() + 10000,
    ).catch(() => undefined);
  }
  private async once(
    input: GeminiInput,
    documents: PreparedAiDocument[],
    deadline: number,
  ): Promise<GeminiOutput> {
    if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(input.modelName))
      throw unavailable();
    const parts: Record<string, unknown>[] = [];
    const uploads: string[] = [];
    try {
      const manifest = documents.map((d) => ({
        documentId: d.version.documentId,
        versionId: d.version.id,
        fileName: d.version.fileName,
        mimeType: d.version.mimeType,
        blocks: d.blocks,
      }));
      const prompt = JSON.stringify({
        instructions: input.prompt.userPromptTemplate,
        input: input.input,
        sourceDocuments: manifest,
      });
      if (prompt.length > 2_000_000) throw unavailable();
      parts.push({ text: prompt });
      for (const d of documents) {
        if (d.version.mimeType !== "application/pdf") continue;
        if (d.bytes.byteLength <= 8 * 1024 * 1024)
          parts.push({
            inlineData: {
              mimeType: d.version.mimeType,
              data: Buffer.from(d.bytes).toString("base64"),
            },
          });
        else {
          const file = await this.upload(d, deadline);
          uploads.push(file.name);
          parts.push({
            fileData: { mimeType: d.version.mimeType, fileUri: file.uri },
          });
        }
      }
      const schema = z.strictObject({
        confidence: z.number().min(0).max(100),
        summary: z.string().max(100000),
        data: aiDataSchemas[input.jobType],
      });
      const response = provider.parse(
        await json(
          await this.request(
            `${BASE}/v1beta/models/${input.modelName}:generateContent`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                systemInstruction: {
                  parts: [{ text: input.prompt.systemPrompt }],
                },
                contents: [{ role: "user", parts }],
                generationConfig: {
                  temperature: 0.1,
                  maxOutputTokens: 16000,
                  responseMimeType: "application/json",
                  responseJsonSchema: z.toJSONSchema(schema, {
                    unrepresentable: "any",
                  }),
                },
              }),
            },
            deadline,
          ),
        ),
      );
      const text = response.candidates[0]!.content.parts.filter(
        (p) => !p.thought && p.text,
      )
        .map((p) => p.text)
        .join("");
      const output = validateAiOutput(
          input.jobType,
          JSON.parse(text),
          documents.length
            ? {
                ...input.context,
                documents: documents.map((d) => ({
                  documentId: d.version.documentId,
                  versionId: d.version.id,
                })),
              }
            : input.context,
        ),
        usage = response.usageMetadata;
      return {
        output,
        usage: {
          inputTokens: usage?.promptTokenCount ?? 0,
          outputTokens: usage?.candidatesTokenCount ?? 0,
          totalTokens: usage?.totalTokenCount ?? 0,
        },
      };
    } finally {
      await Promise.all(uploads.map((name) => this.remove(name)));
    }
  }
  async generate(input: GeminiInput): Promise<GeminiOutput> {
    const deadline = Date.now() + 240000;
    try {
      if (
        !["DOCUMENT_EXTRACTION", "CONTRACT_EXTRACTION"].includes(input.jobType)
      )
        return await this.once(input, [], deadline);
      if (!input.documents.length) throw unavailable();
      const outputs: GeminiOutput[] = [];
      for (const doc of input.documents)
        outputs.push(await this.once(input, [doc], deadline));
      const fields: unknown[] = [],
        missing = new Set<string>(),
        risks = new Set<string>();
      outputs.forEach((r, index) => {
        const data = r.output.data as {
          fields: Record<string, unknown>[];
          missingInformation: string[];
          risks: string[];
        };
        fields.push(
          ...data.fields.map((f) => ({
            ...f,
            key: `document${index + 1}.${f.key}`,
          })),
        );
        data.missingInformation.forEach((v) => missing.add(v));
        data.risks.forEach((v) => risks.add(v));
      });
      const output = validateAiOutput(
        input.jobType,
        {
          confidence: Math.min(...outputs.map((o) => o.output.confidence)),
          summary: outputs
            .map(
              (o, i) =>
                `${input.documents[i]!.version.fileName}: ${o.output.summary}`,
            )
            .join("\n\n"),
          data: { fields, missingInformation: [...missing], risks: [...risks] },
        },
        input.context,
      );
      return {
        output,
        usage: outputs.reduce(
          (sum, o) => ({
            inputTokens: sum.inputTokens + o.usage.inputTokens,
            outputTokens: sum.outputTokens + o.usage.outputTokens,
            totalTokens: sum.totalTokens + o.usage.totalTokens,
          }),
          { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        ),
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw unavailable();
    }
  }
}
