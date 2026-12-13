import type { FileRoutesByTo } from "@/routeTree.gen";

type StaticRoutePath = Exclude<keyof FileRoutesByTo, `${string}$${string}`>;

export type { StaticRoutePath };
