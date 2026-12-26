import { cookies } from "next/headers";
import { z } from "zod";
import { getBaseUrl } from "@/lib/getBaseUrl";
import { externalRequestSignal } from "@/lib/security/timeouts";
import type { MaterialsSubjectSection } from "./materials.types";

const overview = z.object({
  subjects: z.array(z.object({
    id: z.string(),
    name: z.string(),
    displayName: z.string(),
    examCode: z.string().nullable(),
    topics: z.array(z.object({
      id: z.string(),
      title: z.string(),
      sortOrder: z.number().int(),
      questionCount: z.number().int().nonnegative(),
      questionsAttempted: z.number().int().nonnegative(),
      progressPercentage: z.number().min(0).max(100),
    })),
  })),
});

// Only a successful, valid response can establish that the catalogue is empty.
export async function getMaterialsOverview(): Promise<MaterialsSubjectSection[] | null> {
  const cookieStore = await cookies();
  const cookieHeader = cookieStore
    .getAll()
    .map(({ name, value }) => `${name}=${value}`)
    .join("; ");

  const baseUrl = await getBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/v1/materials/overview`, {
      headers: { Cookie: cookieHeader },
      cache: "no-store",
      redirect: "error",
      signal: externalRequestSignal(),
    });
    if (!res.ok) return null;

    const result = overview.safeParse(await res.json());
    return result.success ? result.data.subjects : null;
  } catch {
    return null;
  }
}
