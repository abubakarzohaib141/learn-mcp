export type SpanAttributes = Record<string, string | number | boolean | null | undefined>;

function safeErrorType(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

export function logToolCall(input: {
  tool?: string;
  method?: string;
  orgId: string;
  userId: string;
  requestId?: string;
  startedAt: number;
  outcome: string;
  httpStatus: number;
  errorType?: string;
}) {
  console.log(JSON.stringify({
    type: "mcp.tool",
    tool: input.tool,
    method: input.method,
    orgId: input.orgId,
    userId: input.userId,
    requestId: input.requestId,
    durationMs: Date.now() - input.startedAt,
    outcome: input.outcome,
    httpStatus: input.httpStatus,
    ...(input.errorType ? { errorType: input.errorType } : {})
  }));
}

export async function withObservedSpan<T>(name: string, attributes: SpanAttributes, run: () => Promise<T>): Promise<T> {
  const spanId = crypto.randomUUID();
  const startedAt = Date.now();
  console.log(JSON.stringify({ type: "trace.span.start", spanId, name, attributes }));
  try {
    const result = await run();
    console.log(JSON.stringify({ type: "trace.span.end", spanId, name, durationMs: Date.now() - startedAt, outcome: "ok" }));
    return result;
  } catch (error) {
    console.log(JSON.stringify({ type: "trace.span.end", spanId, name, durationMs: Date.now() - startedAt, outcome: "error", errorType: safeErrorType(error) }));
    throw error;
  }
}

