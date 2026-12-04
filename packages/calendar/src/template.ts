// Absolute path of the downloadable CSV template [BE-CAL-04]; the API serves it.
import { fileURLToPath } from 'node:url';

export const CSV_TEMPLATE_PATH: string = fileURLToPath(
  new URL('../templates/plantilla-calendario.csv', import.meta.url),
);
