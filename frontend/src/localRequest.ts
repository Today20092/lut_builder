import { Data, Effect, Schema } from "effect"

const ErrorResponseSchema = Schema.Struct({ error: Schema.optional(Schema.String) })

export class LocalRequestError extends Data.TaggedError("LocalRequestError")<{
  readonly message: string
  readonly cause: unknown
}> {}

/** POST to the local workspace server; `fallback` is shown when a failure carries no message. */
export function localRequest<A>({
  token,
  path,
  body,
  read,
  fallback,
  keepalive = false,
}: {
  token: string
  path: string
  body: object
  read: (response: Response) => Promise<A>
  fallback: string
  keepalive?: boolean
}): Effect.Effect<A, LocalRequestError> {
  const upload = body instanceof File
  return Effect.tryPromise({
    try: async (signal) => {
      const response = await fetch(path, {
        method: "POST",
        keepalive,
        signal,
        headers: {
          "Content-Type": upload ? "application/octet-stream" : "application/json",
          "X-LUT-Builder-Token": token,
        },
        body: upload ? body : JSON.stringify(body),
      })
      if (!response.ok) {
        const failure = Schema.decodeUnknownSync(ErrorResponseSchema)(await response.json())
        throw new Error(failure.error || fallback)
      }
      return read(response)
    },
    catch: (cause) => new LocalRequestError({ message: cause instanceof Error ? cause.message : fallback, cause }),
  })
}
