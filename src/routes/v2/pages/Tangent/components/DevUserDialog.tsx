import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BlockStack } from "@/components/ui/layout";
import { Text } from "@/components/ui/typography";
import { joinAsDevCollaborator } from "@/routes/v2/pages/Tangent/services/devCollaborator";

export function DevUserDialog({ baseUrl }: { baseUrl: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function returnToChat() {
    const url = new URL(window.location.href);
    url.searchParams.delete("devUser");
    window.location.replace(url.href);
  }

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await joinAsDevCollaborator(baseUrl, {
        name: String(data.get("name")).trim(),
        email: String(data.get("email")).trim(),
      });
      returnToChat();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not join this chat.",
      );
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && returnToChat()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Join as a test user</DialogTitle>
          <DialogDescription>
            Use this name and email in this tab’s local Tangent chats.
          </DialogDescription>
        </DialogHeader>
        <form autoComplete="off" onSubmit={join}>
          <BlockStack gap="4">
            <BlockStack gap="2">
              <Label htmlFor="dev-user-name">Name</Label>
              <Input id="dev-user-name" name="name" maxLength={100} required />
            </BlockStack>
            <BlockStack gap="2">
              <Label htmlFor="dev-user-email">Email</Label>
              <Input
                id="dev-user-email"
                name="email"
                type="email"
                maxLength={254}
                required
              />
            </BlockStack>
            {error && (
              <Text role="alert" tone="critical" size="sm">
                {error}
              </Text>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={returnToChat}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Joining…" : "Join"}
              </Button>
            </DialogFooter>
          </BlockStack>
        </form>
      </DialogContent>
    </Dialog>
  );
}
