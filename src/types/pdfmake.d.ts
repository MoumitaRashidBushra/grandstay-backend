declare module 'pdfmake/js/index.js' {
  interface PdfMakeFontSet {
    Roboto: {
      normal: string;
      bold: string;
      italics: string;
      bolditalics: string;
    };
  }

  interface PdfDocumentDefinition {
    content: Array<unknown>;
    styles?: Record<string, Record<string, unknown>>;
    defaultStyle?: Record<string, unknown>;
    pageSize?: string;
    pageMargins?: number[];
  }

  interface PdfDocument {
    getBuffer(): Promise<Buffer>;
  }

  interface PdfMake {
    setFonts(fonts: PdfMakeFontSet): void;
    createPdf(definition: PdfDocumentDefinition): PdfDocument;
  }

  const pdfmake: PdfMake;
  export default pdfmake;
}
