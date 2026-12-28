/** The text of a response, given up as soon as more than `max` bytes have arrived: the server need not say the size, or say it right. */
export async function readLimited(res: Response, max: number): Promise<string> {
  const decoder = new TextDecoder()
  let size = 0
  let text = ""
  if (res.body)
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength
      if (size > max) throw new Error("the file is too large") // leaving the loop cancels the download
      text += decoder.decode(chunk, { stream: true })
    }
  return text + decoder.decode()
}
