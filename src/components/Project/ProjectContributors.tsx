import { BlockStack } from "@/components/ui/layout";
import { Text } from "@/components/ui/typography";
import { useProjectContributors } from "@/services/projects/useProjectContributors";

export function ProjectContributors({ projectId }: { projectId: string }) {
  const { data, error, isPending } = useProjectContributors(projectId);
  if (data === null) return null;

  return (
    <BlockStack gap="1">
      <Text size="sm" weight="medium">
        Contributors
      </Text>
      {data?.length ? (
        <ul aria-label="Contributors" className="space-y-1 break-words text-sm">
          {data.map((person) => (
            <li key={person}>{person}</li>
          ))}
        </ul>
      ) : (
        <Text size="sm" tone="subdued">
          {error?.message ??
            (isPending ? "Loading contributors…" : "No contributors yet.")}
        </Text>
      )}
    </BlockStack>
  );
}
