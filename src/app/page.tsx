import { Building2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function HomePage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium text-muted-foreground">
          Vendors · Sourcing · Spend
        </p>
        <h1 className="text-3xl font-bold">ProcureMaster</h1>
        <p className="text-muted-foreground">
          Bring every procurement decision into view.
        </p>
      </div>
      <Card>
        <CardHeader>
          <Building2 className="mb-2 size-8" aria-hidden="true" />
          <CardTitle>Welcome to your procurement workspace</CardTitle>
          <CardDescription>
            One place for your procurement team and supplier relationships.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">
            Workspace access is being prepared. Sign-in and organization setup
            will be available next.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
