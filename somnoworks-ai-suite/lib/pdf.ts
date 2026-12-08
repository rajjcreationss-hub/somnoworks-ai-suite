import PDFParser from "pdf2json";

export async function extractPdfText(pdfBuffer: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const pdfParser = new PDFParser();

    pdfParser.on("pdfParser_dataError", (err: Error | { parserError: Error }) => {
  reject(err instanceof Error ? err : err.parserError);
});

    pdfParser.on("pdfParser_dataReady", () => {
      const text = pdfParser.getRawTextContent();
      resolve(text);
    });

    pdfParser.parseBuffer(pdfBuffer);
  });
}