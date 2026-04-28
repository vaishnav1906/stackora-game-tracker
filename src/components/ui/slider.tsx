import * as React from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { cn } from "@/lib/utils";

const Slider = React.forwardRef<
  React.ElementRef<typeof SliderPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root>
>(({ className, ...props }, ref) => (
  <SliderPrimitive.Root
    ref={ref}
    className={cn("relative flex w-full touch-none select-none items-center py-3", className)}
    {...props}
  >
    <SliderPrimitive.Track className="relative h-2 w-full grow overflow-hidden rounded-full bg-surface-3 shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)]">
      <SliderPrimitive.Range className="absolute h-full bg-gradient-gold" />
    </SliderPrimitive.Track>
    <SliderPrimitive.Thumb
      className="block h-6 w-6 rounded-full bg-gradient-gold ring-2 ring-gold/60 shadow-[0_2px_10px_rgba(0,0,0,0.6),0_0_0_4px_hsl(var(--gold)/0.15)] transition-transform duration-200 ease-premium hover:scale-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold/40 disabled:pointer-events-none disabled:opacity-50"
    />
  </SliderPrimitive.Root>
));
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };
