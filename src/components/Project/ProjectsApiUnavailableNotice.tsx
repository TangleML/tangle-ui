import { Link } from "@tanstack/react-router";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Icon } from "@/components/ui/icon";
import { Paragraph } from "@/components/ui/typography";
import { APP_ROUTES } from "@/routes/appRoutes";

export const PROJECTS_API_UNAVAILABLE =
  "Projects aren't available on this backend";

export function ProjectsApiUnavailableNotice() {
  return (
    <Alert className="w-fit">
      <Icon name="Info" />
      <AlertTitle>{PROJECTS_API_UNAVAILABLE}</AlertTitle>
      <AlertDescription>
        <Paragraph size="sm" tone="subdued">
          Projects need a Tangle backend that includes the Projects API. You can
          turn Projects off in Beta Features.
        </Paragraph>
        <Link
          to={APP_ROUTES.SETTINGS_BETA_FEATURES}
          className="text-sm underline"
        >
          Open Beta Features
        </Link>
      </AlertDescription>
    </Alert>
  );
}
