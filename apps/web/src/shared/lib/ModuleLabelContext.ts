import { PRODUCT_NAME } from "@crm/contracts";
import { createContext } from "react";

/** Nome do módulo aberto (ex.: "Agenda"); usado como rótulo padrão dos modais. */
export const ModuleLabelContext = createContext(PRODUCT_NAME);
