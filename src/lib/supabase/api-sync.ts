import { toast } from "sonner";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (id: string) => UUID_RE.test(id);

export async function syncApi(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error(`[syncApi] ${method} ${url} failed (${res.status}):`, text);
      if (res.status !== 401) {
        toast.error(`Database sync failed (${res.status})`);
      }
      return false;
    }
    return true;
  } catch (err) {
    console.error(`[syncApi] ${method} ${url} error:`, err);
    return false;
  }
}
