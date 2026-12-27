/** Una línea de texto de la foto, con su sitio en píxeles. */
export interface TextLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Inclinación en grados. */
  angle: number;
}

export interface PhotoText {
  width: number;
  height: number;
  lines: readonly TextLine[];
}

/** Lee el texto de una foto sin que salga del teléfono. */
export interface TextReader {
  read(uri: string): Promise<PhotoText>;
}
