/** Una notificación tal como llega. Solo vive en memoria: nunca se guarda ni se registra. */
export interface RawNotification {
  packageName: string;
  title: string;
  text: string;
  /** Otros textos del mismo aviso (versión corta, subtítulo). Solo los mira el filtro de seguridad. */
  rest?: string;
  /** Momento en que se publicó (ms). */
  postedAt: number;
}

export interface NotificationReader {
  /** false en iOS, en teléfonos que no lo permiten y en el APK sin esta función. */
  available(): boolean;
  granted(): boolean;
  /** Abre la pantalla de Android donde se da el permiso. */
  openPermission(): void;
  /** Qué apps se pueden leer. El lado nativo descarta las demás sin abrir su contenido. Vacío: no se lee nada. */
  allow(packages: readonly string[]): void;
  /** Las de las apps permitidas que siguen en la barra de notificaciones. */
  active(): Promise<RawNotification[]>;
}
