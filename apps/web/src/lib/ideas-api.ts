import { apiFetch } from "./api-client";
import type {
  CreateIdeaPayload,
  IdeaPage,
  IdeaView,
  ListIdeasParams,
  UpdateIdeaPayload,
  UpdateIdeaStatusPayload,
} from "@/types/ideas";

export function listIdeas(params: ListIdeasParams = {}): Promise<IdeaPage> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.branchId) query.set("branchId", params.branchId);
  if (params.includeDeleted !== undefined) query.set("includeDeleted", String(params.includeDeleted));
  if (params.page !== undefined) query.set("page", String(params.page));
  if (params.pageSize !== undefined) query.set("pageSize", String(params.pageSize));
  const qs = query.toString();
  return apiFetch<IdeaPage>(qs ? `/ideas?${qs}` : "/ideas");
}

export function getIdea(id: string): Promise<IdeaView> {
  return apiFetch<IdeaView>(`/ideas/${id}`);
}

export function createIdea(payload: CreateIdeaPayload): Promise<IdeaView> {
  return apiFetch<IdeaView>("/ideas", { method: "POST", body: payload });
}

export function updateIdea(id: string, payload: UpdateIdeaPayload): Promise<IdeaView> {
  return apiFetch<IdeaView>(`/ideas/${id}`, { method: "PATCH", body: payload });
}

export function updateIdeaStatus(id: string, payload: UpdateIdeaStatusPayload): Promise<IdeaView> {
  return apiFetch<IdeaView>(`/ideas/${id}/status`, { method: "PATCH", body: payload });
}

export function deleteIdea(id: string): Promise<void> {
  return apiFetch<void>(`/ideas/${id}`, { method: "DELETE" });
}
