import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { useAwaitAuthorization } from "@/components/shared/Authentication/useAwaitAuthorization";
import { useBackend } from "@/providers/BackendProvider";
import { ONBOARDING_MY_RUN_COUNT_KEY } from "@/providers/OnboardingProvider/onboardingQueryKeys";
import { useRunSubmissionAnnotations } from "@/providers/RunSubmissionScopeProvider";
import { useRecordProjectContribution } from "@/services/projects/useProjectContributors";
import { invalidateProjectRunQueries } from "@/services/projects/useProjectRuns";
import type { PipelineRun } from "@/types/pipelineRun";
import type { ArgumentType, ComponentSpec } from "@/utils/componentSpec";
import {
  projectIdsFromAnnotations,
  projectRunAnnotations,
} from "@/utils/projectRunAnnotation";
import { submitPipelineRun } from "@/utils/submitPipeline";

import { isAuthorizationRequired } from "../../Authentication/helpers";
import { useAuthLocalStorage } from "../../Authentication/useAuthLocalStorage";

interface SubmitPipelineVariables {
  componentSpec: ComponentSpec;
  taskArguments?: Record<string, ArgumentType>;
  projectIds?: readonly string[];
  teamId?: string;
  onSuccess: (data: PipelineRun) => void;
  onError: (error: Error | string) => void;
}

export function useSubmitPipeline() {
  const { awaitAuthorization, isAuthorized } = useAwaitAuthorization();
  const queryClient = useQueryClient();
  const { getToken } = useAuthLocalStorage();

  const { backendUrl } = useBackend();
  const recordContribution = useRecordProjectContribution();
  const scopeAnnotations = useRunSubmissionAnnotations();

  const authorizationToken = useRef<string | undefined>(getToken());

  const annotationsFor = (projectIds?: readonly string[]) => ({
    ...scopeAnnotations,
    ...projectRunAnnotations(projectIds ?? []),
  });

  return useMutation({
    mutationFn: async ({
      componentSpec,
      taskArguments,
      projectIds,
      teamId,
      onSuccess,
      onError,
    }: SubmitPipelineVariables) => {
      const authorizationRequired = isAuthorizationRequired();
      if (authorizationRequired && !isAuthorized) {
        const token = await awaitAuthorization();
        if (token) {
          authorizationToken.current = token;
        }
      }

      const annotations = annotationsFor(projectIds);
      return new Promise<PipelineRun>((resolve, reject) => {
        submitPipelineRun(componentSpec, backendUrl, {
          authorizationToken: authorizationToken.current,
          teamId,
          taskArguments,
          runAnnotations: annotations,
          onSuccess: (data) => {
            for (const id of projectIdsFromAnnotations(annotations))
              recordContribution(id);
            resolve(data);
            onSuccess(data);
          },
          onError: (error) => {
            reject(error);
            onError(error);
          },
        });
      });
    },
    onSuccess: async (_run, { projectIds }) => {
      await queryClient.invalidateQueries({
        queryKey: ["pipelineRuns"],
      });
      // Refresh the onboarding checklist's run-count so a first run flips
      // `execute_run` immediately rather than after the 5-minute stale window.
      await queryClient.invalidateQueries({
        queryKey: ONBOARDING_MY_RUN_COUNT_KEY,
      });
      await invalidateProjectRunQueries(
        queryClient,
        annotationsFor(projectIds),
      );
    },
  });
}
