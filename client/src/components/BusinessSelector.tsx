import { Check, ChevronsUpDown, Building2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useBusinessContext } from "@/contexts/BusinessContext";
import { useState } from "react";

export function BusinessSelector() {
  const { selectedBusiness, allBusinesses, isLoadingBusinesses, switchToBusiness } = useBusinessContext();
  const [open, setOpen] = useState(false);

  if (isLoadingBusinesses) {
    return (
      <div className="flex items-center space-x-2">
        <Building2 className="h-4 w-4" />
        <span className="text-sm">Loading...</span>
      </div>
    );
  }

  if (!selectedBusiness) {
    return (
      <div className="flex items-center space-x-2 text-muted-foreground">
        <Building2 className="h-4 w-4" />
        <span className="text-sm">No business selected</span>
      </div>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-[200px] justify-between"
          data-testid="button-business-selector"
        >
          <div className="flex items-center space-x-2 truncate">
            <Building2 className="h-4 w-4 shrink-0" />
            <span className="truncate">{selectedBusiness.name}</span>
          </div>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[200px] p-0">
        <Command>
          <CommandInput placeholder="Search businesses..." />
          <CommandEmpty>No business found.</CommandEmpty>
          <CommandGroup>
            {allBusinesses.map((business) => (
              <CommandItem
                key={business.id}
                value={business.name}
                onSelect={() => {
                  switchToBusiness(business.id);
                  setOpen(false);
                }}
                data-testid={`option-business-${business.id}`}
              >
                <Check
                  className={cn(
                    "mr-2 h-4 w-4",
                    selectedBusiness.id === business.id ? "opacity-100" : "opacity-0"
                  )}
                />
                <div className="flex flex-col">
                  <span className="font-medium">{business.name}</span>
                  {business.email && (
                    <span className="text-xs text-muted-foreground">{business.email}</span>
                  )}
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        </Command>
      </PopoverContent>
    </Popover>
  );
}