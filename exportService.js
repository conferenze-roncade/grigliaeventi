import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableRow,
  TableCell,
  TextRun,
  ExternalHyperlink,
  WidthType,
  PageOrientation,
  AlignmentType,
  BorderStyle,
  ShadingType,
  VerticalAlign,
  HeadingLevel
} from 'docx';
import { saveAs } from 'file-saver';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  calcolaGiornoSettimana,
  formattaDataItaliana,
  componiTestoRsvp
} from '../utils/dateUtils';

const INTESTAZIONI_COLONNE = [
  'Giorno della settimana',
  'Data',
  'Orario',
  'Luogo',
  'Tipologia dell’evento',
  'Titolo e descrizione',
  'Proponente / Organizzatore',
  'Invito specifico',
  'RSVP / Iscrizione'
];

function capitalizza(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function getTimestampItaliano() {
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    dateStyle: 'long',
    timeStyle: 'short'
  }).format(new Date());
}

/**
 * Esporta la griglia degli eventi in formato Microsoft Word (.docx) istituzionale:
 * - Pagina A4 Orizzontale (Landscape) per contenere agevolmente le 9 colonne
 * - Intestazione ripetuta automaticamente su ogni pagina (tableHeader: true)
 * - Righe protette da interruzioni a metà testo (cantSplit: true)
 * - Città riportata sopra la sede specifica
 * - Link di iscrizione ed email realmente cliccabili (ExternalHyperlink)
 */
export async function esportaWordDocx(eventi, titoloDocumento = 'Agenda Appuntamenti Istituzionali') {
  const borderThin = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: 'CBD5E1'
  };

  const cellBorders = {
    top: borderThin,
    bottom: borderThin,
    left: borderThin,
    right: borderThin
  };

  // Larghezze percentuali ottimizzate per le 9 colonne su A4 Orizzontale (totale 100%)
  const colWidthsPct = [8, 8, 6, 13, 10, 23, 12, 10, 10];

  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: INTESTAZIONI_COLONNE.map((titoloCol, idx) =>
      new TableCell({
        width: { size: colWidthsPct[idx], type: WidthType.PERCENTAGE },
        shading: { fill: '102A43', type: ShadingType.CLEAR, color: 'auto' },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 120, bottom: 120, left: 100, right: 100 },
        borders: cellBorders,
        children: [
          new Paragraph({
            alignment: AlignmentType.LEFT,
            children: [
              new TextRun({
                text: titoloCol,
                bold: true,
                color: 'FFFFFF',
                size: 18, // 9pt
                font: 'Calibri'
              })
            ]
          })
        ]
      })
    )
  });

  const dataRows = eventi.map((ev, rowIdx) => {
    const bgFill = rowIdx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
    const giorno = calcolaGiornoSettimana(ev.data);
    const dataFmt = formattaDataItaliana(ev.data);
    const testoRsvp = componiTestoRsvp(ev);

    // Costruzione paragrafi cella RSVP (completamente vuota se non previsto)
    const rsvpChildren = [];
    if (testoRsvp || ev.rsvpLink) {
      if (testoRsvp) {
        rsvpChildren.push(
          new Paragraph({
            spacing: { after: ev.rsvpLink ? 60 : 0 },
            children: [
              new TextRun({
                text: testoRsvp,
                size: 18,
                font: 'Calibri',
                color: '0F172A'
              })
            ]
          })
        );
      }
      if (ev.rsvpLink) {
        const cleanUrl = ev.rsvpLink.startsWith('http') ? ev.rsvpLink : `https://${ev.rsvpLink}`;
        rsvpChildren.push(
          new Paragraph({
            children: [
              new ExternalHyperlink({
                link: cleanUrl,
                children: [
                  new TextRun({
                    text: cleanUrl,
                    style: 'Hyperlink',
                    color: '1D4ED8',
                    underline: {},
                    size: 17,
                    font: 'Calibri'
                  })
                ]
              })
            ]
          })
        );
      }
    } else {
      rsvpChildren.push(new Paragraph({ children: [] }));
    }

    const makeSimpleCell = (text, widthPct, bold = false) =>
      new TableCell({
        width: { size: widthPct, type: WidthType.PERCENTAGE },
        shading: { fill: bgFill, type: ShadingType.CLEAR, color: 'auto' },
        verticalAlign: VerticalAlign.TOP,
        margins: { top: 100, bottom: 100, left: 100, right: 100 },
        borders: cellBorders,
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: text || 'Non indicato',
                bold,
                size: 18,
                font: 'Calibri',
                color: '0F172A'
              })
            ]
          })
        ]
      });

    return new TableRow({
      cantSplit: true,
      children: [
        // 1. Giorno della settimana (per esteso)
        makeSimpleCell(giorno, colWidthsPct[0]),
        // 2. Data
        makeSimpleCell(dataFmt, colWidthsPct[1], true),
        // 3. Orario
        makeSimpleCell(ev.orario || 'Non indicato', colWidthsPct[2]),
        // 4. Luogo: Città riga 1, Sede specifica riga sottostante
        new TableCell({
          width: { size: colWidthsPct[3], type: WidthType.PERCENTAGE },
          shading: { fill: bgFill, type: ShadingType.CLEAR, color: 'auto' },
          verticalAlign: VerticalAlign.TOP,
          margins: { top: 100, bottom: 100, left: 100, right: 100 },
          borders: cellBorders,
          children: [
            new Paragraph({
              spacing: { after: 40 },
              children: [
                new TextRun({
                  text: ev.citta || 'Non indicato',
                  bold: true,
                  size: 18,
                  font: 'Calibri',
                  color: '0F172A'
                })
              ]
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: ev.sede || 'Non indicato',
                  size: 17,
                  font: 'Calibri',
                  color: '334155'
                })
              ]
            })
          ]
        }),
        // 5. Tipologia dell'evento
        makeSimpleCell(ev.tipologia || 'Non indicato', colWidthsPct[4]),
        // 6. Titolo e descrizione
        new TableCell({
          width: { size: colWidthsPct[5], type: WidthType.PERCENTAGE },
          shading: { fill: bgFill, type: ShadingType.CLEAR, color: 'auto' },
          verticalAlign: VerticalAlign.TOP,
          margins: { top: 100, bottom: 100, left: 100, right: 100 },
          borders: cellBorders,
          children: [
            new Paragraph({
              spacing: { after: 50 },
              children: [
                new TextRun({
                  text: ev.titolo || 'Non indicato',
                  bold: true,
                  size: 19,
                  font: 'Calibri',
                  color: '102A43'
                })
              ]
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: ev.descrizione || 'Non indicato',
                  size: 17,
                  font: 'Calibri',
                  color: '334155'
                })
              ]
            })
          ]
        }),
        // 7. Proponente/Organizzatore
        makeSimpleCell(ev.organizzatore || 'Non indicato', colWidthsPct[6]),
        // 8. Invito specifico
        makeSimpleCell(ev.invitoSpecifico || 'Non indicato', colWidthsPct[7]),
        // 9. RSVP / Iscrizione
        new TableCell({
          width: { size: colWidthsPct[8], type: WidthType.PERCENTAGE },
          shading: { fill: bgFill, type: ShadingType.CLEAR, color: 'auto' },
          verticalAlign: VerticalAlign.TOP,
          margins: { top: 100, bottom: 100, left: 100, right: 100 },
          borders: cellBorders,
          children: rsvpChildren
        })
      ]
    });
  });

  const doc = new Document({
    creator: 'Agenda Istituzionale',
    title: titoloDocumento,
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: PageOrientation.LANDSCAPE
            },
            margin: {
              top: 720,
              right: 720,
              bottom: 720,
              left: 720
            }
          }
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: titoloDocumento.toUpperCase(),
                bold: true,
                size: 28,
                font: 'Calibri',
                color: '102A43'
              })
            ]
          }),
          new Paragraph({
            spacing: { after: 240 },
            children: [
              new TextRun({
                text: `Prospetto aggiornato al ${getTimestampItaliano()} (Fuso orario Europe/Rome) — Totale appuntamenti: ${eventi.length}`,
                italics: true,
                size: 18,
                font: 'Calibri',
                color: '475569'
              })
            ]
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [headerRow, ...dataRows]
          })
        ]
      }
    ]
  });

  const blob = await Packer.toBlob(doc);
  const slug = titoloDocumento.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  saveAs(blob, `${slug}-${new Date().toISOString().slice(0, 10)}.docx`);
}

/**
 * Esporta la griglia degli eventi in formato PDF istituzionale A4 Orizzontale:
 * - Intestazioni ripetute su ogni nuova pagina
 * - Nessuna riga tagliata o testo sovrapposto
 * - Città sopra la sede specifica
 * - Annotazione link cliccabile nella colonna RSVP quando è presente un URL
 */
export function esportaPdfIstituzionale(eventi, titoloDocumento = 'Agenda Appuntamenti Istituzionali') {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  // Intestazione istituzionale
  doc.setFillColor(16, 42, 67);
  doc.rect(10, 10, 277, 14, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(titoloDocumento.toUpperCase(), 14, 17.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Aggiornato al ${getTimestampItaliano()} — Appuntamenti: ${eventi.length}`,
    14,
    22
  );

  const linkMapByRow = {};

  const body = eventi.map((ev, index) => {
    const giorno = calcolaGiornoSettimana(ev.data);
    const dataFmt = formattaDataItaliana(ev.data);
    const luogo = `${ev.citta || 'Non indicato'}\n${ev.sede || 'Non indicato'}`;
    const titoloDesc = `${ev.titolo || 'Non indicato'}\n${ev.descrizione || 'Non indicato'}`;
    const rsvpBase = componiTestoRsvp(ev);
    let rsvpCell = rsvpBase;

    if (ev.rsvpLink) {
      const cleanUrl = ev.rsvpLink.startsWith('http') ? ev.rsvpLink : `https://${ev.rsvpLink}`;
      linkMapByRow[index] = cleanUrl;
      rsvpCell = rsvpBase ? `${rsvpBase}\n${cleanUrl}` : cleanUrl;
    }

    return [
      giorno,
      dataFmt,
      ev.orario || 'Non indicato',
      luogo,
      ev.tipologia || 'Non indicato',
      titoloDesc,
      ev.organizzatore || 'Non indicato',
      ev.invitoSpecifico || 'Non indicato',
      rsvpCell // rimane '' se non è prevista alcuna procedura RSVP
    ];
  });

  autoTable(doc, {
    startY: 27,
    margin: { left: 10, right: 10, top: 15, bottom: 14 },
    head: [INTESTAZIONI_COLONNE],
    body,
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: 2.4,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'top',
      overflow: 'linebreak'
    },
    headStyles: {
      fillColor: [16, 42, 67],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      valign: 'middle'
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    columnStyles: {
      0: { cellWidth: 21 }, // Giorno
      1: { cellWidth: 21, fontStyle: 'bold' }, // Data
      2: { cellWidth: 16 }, // Orario
      3: { cellWidth: 35 }, // Luogo (Città 
 Sede)
      4: { cellWidth: 26 }, // Tipologia
      5: { cellWidth: 66 }, // Titolo e descrizione
      6: { cellWidth: 32 }, // Organizzatore
      7: { cellWidth: 29 }, // Invito specifico
      8: { cellWidth: 31 }  // RSVP / Iscrizione
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 8 && linkMapByRow[data.row.index]) {
        data.cell.styles.textColor = [29, 78, 216];
      }
    },
    didDrawCell: (data) => {
      // Rende l'intera cella RSVP cliccabile verso il link di iscrizione nel PDF esportato
      if (data.section === 'body' && data.column.index === 8) {
        const url = linkMapByRow[data.row.index];
        if (url) {
          doc.link(data.cell.x, data.cell.y, data.cell.width, data.cell.height, { url });
        }
      }
    },
    didDrawPage: (data) => {
      const pageCount = doc.internal.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Agenda Istituzionale — Pagina ${data.pageNumber} di ${pageCount}`,
        287,
        203,
        { align: 'right' }
      );
    }
  });

  const slug = titoloDocumento.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`${slug}-${new Date().toISOString().slice(0, 10)}.pdf`);
}
