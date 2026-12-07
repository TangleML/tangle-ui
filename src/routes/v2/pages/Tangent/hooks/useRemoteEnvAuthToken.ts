import { useQuery } from "@tanstack/react-query";

import { userQueryOptions } from "@/hooks/useUserDetails";
import { createUnsignedJwt } from "@/routes/v2/pages/Tangent/services/createUnsignedJwt";
import { devCollaboratorToken } from "@/routes/v2/pages/Tangent/services/devCollaborator";

export function remoteEnvAuthToken(
  userId: string | undefined,
): string | undefined {
  if (!userId || userId === "Unknown") return undefined;
  return createUnsignedJwt({ email: userId });
}

export function useRemoteEnvAuthToken(
  baseUrl?: string | null,
): string | undefined {
  const { data } = useQuery(userQueryOptions);
  return devCollaboratorToken(baseUrl ?? null) ?? remoteEnvAuthToken(data?.id);
}
