/** Retry only a known structural MCQ failure; never retry quota or authentication errors. */
export async function retryInvalidMcq<T extends { status: number; body: Record<string, unknown> }>(
  request: (retry: boolean) => Promise<T>,
  onRetry: () => void,
): Promise<T> {
  const first = await request(false);
  if (first.status !== 502 || first.body.code !== "invalid_mcq_options") return first;
  onRetry();
  return request(true);
}
