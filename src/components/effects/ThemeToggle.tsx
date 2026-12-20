import { forwardRef, useEffect, useRef, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { startThemeInk } from "./themeInk";

export const ThemeToggle = forwardRef<HTMLButtonElement, React.ComponentPropsWithoutRef<typeof Button>>(
  function ThemeToggle({ className, onClick, ...props }, ref) {
    const { resolvedTheme, setTheme } = useTheme();
    const dark = resolvedTheme === "dark";
    const [target, setTarget] = useState<boolean>();
    const sweep = useRef<ReturnType<typeof startThemeInk>>();

    // Settle the selection if navigation removes the button mid-animation.
    useEffect(() => () => { sweep.current?.finish(); }, []);

    function toggle(event: React.MouseEvent<HTMLButtonElement>) {
      onClick?.(event);
      if (event.defaultPrevented) return;
      if (sweep.current) {
        setTarget(sweep.current.reverse());
        return;
      }
      setTarget(!dark);
      sweep.current = startThemeInk(event.currentTarget, !dark, (nextDark) => {
        sweep.current = undefined;
        setTheme(nextDark ? "dark" : "light");
        setTarget(undefined);
      });
    }

    const Icon = dark ? Sun : Moon;
    return (
      <Button
        ref={ref}
        type="button"
        variant="ghost"
        size="icon"
        role="switch"
        aria-label="Toggle theme"
        aria-checked={target ?? dark}
        onClick={toggle}
        className={cn(
          "h-8 w-8 shrink-0 rounded-full p-0 text-inherit hover:text-inherit",
          "bg-[color-mix(in_srgb,currentColor_5%,transparent)] md:bg-transparent",
          "[transition:background-color_180ms_ease]",
          "hover:bg-[color-mix(in_srgb,currentColor_7%,transparent)] focus-visible:bg-[color-mix(in_srgb,currentColor_7%,transparent)]",
          className,
        )}
        {...props}
      >
        <Icon aria-hidden="true" size={16} strokeWidth={1.5} />
      </Button>
    );
  }
);
