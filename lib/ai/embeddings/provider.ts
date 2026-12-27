import { FakeEmbeddingProvider } from "./fake-provider";
import { OpenAIEmbeddingProvider } from "./openai-provider";
import { EmbeddingProviderError } from "./errors";
import type { EmbeddingProvider, EmbeddingProviderConfig } from "./types";

// Equal-length vectors from different models do not share a coordinate space.
export async function embedConfiguredQuery(
  query: string,
  active: EmbeddingProviderConfig,
  provider: EmbeddingProvider = getConfiguredEmbeddingProvider()
) {
  if (active.provider !== provider.getProviderName() ||
      active.model !== provider.getModelName() ||
      active.dimensions !== provider.getDimensions() ||
      active.embeddingVersion !== getConfiguredEmbeddingVersion()) {
    throw new EmbeddingProviderError("INTERNAL_ERROR", "Embedding configuration mismatch.");
  }
  return provider.embedQuery(query);
}

export function getConfiguredEmbeddingProvider(): EmbeddingProvider {
  const provider = (process.env.AI_EMBEDDING_PROVIDER ?? "openai").toLowerCase();

  if (provider === "openai") {
    return new OpenAIEmbeddingProvider();
  }

  if (provider === "fake") {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Fake embedding provider is not available in production.");
    }
    return new FakeEmbeddingProvider({
      dimensions: readPositiveInt(process.env.AI_EMBEDDING_DIMENSIONS, 1536),
      model: process.env.AI_EMBEDDING_MODEL ?? "fake-embedding-model",
      mode: readFakeMode(process.env.AI_FAKE_EMBEDDING_MODE),
    });
  }

  throw new Error("Unsupported embedding provider.");
}

export function getConfiguredEmbeddingVersion() {
  return readPositiveInt(process.env.AI_EMBEDDING_VERSION, 1);
}

function readPositiveInt(value: string | undefined, fallback: number) {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function readFakeMode(value: string | undefined) {
  if (
    value === "SUCCESS" ||
    value === "FAILURE" ||
    value === "COUNT_MISMATCH" ||
    value === "DIMENSION_MISMATCH" ||
    value === "NON_FINITE"
  ) {
    return value;
  }
  return "SUCCESS";
}
