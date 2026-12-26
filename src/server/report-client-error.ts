"use server";

import { appRouter } from "@/server/api/root";
import { sendDiscordMessage } from "@/server/discord";
import { TRPC_ERROR_CODES_BY_KEY } from "@trpc/server/rpc";
import { z } from "zod";

// Any visitor can call this, so it only accepts known values: no free text
// (or user input) can reach the Discord webhook through it.
const reportSchema = z.object({
  type: z.enum(["query", "mutation"]),
  path: z
    .string()
    .refine((path) => Object.hasOwn(appRouter._def.procedures, path)),
  code: z
    .string()
    .refine(
      (code) =>
        code === "NO_RESPONSE" || Object.hasOwn(TRPC_ERROR_CODES_BY_KEY, code),
    ),
});

export async function reportClientError(report: z.infer<typeof reportSchema>) {
  const parsed = reportSchema.safeParse(report);
  if (!parsed.success) {
    console.warn("[client-error] rejected invalid report");
    return;
  }

  const { type, path, code } = parsed.data;
  console.warn("[client-error] reported", { type, path, code });
  await sendDiscordMessage(`Client error: ${type} \`${path}\` failed: ${code}`);
}
