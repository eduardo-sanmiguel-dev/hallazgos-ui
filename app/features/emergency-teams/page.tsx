import { useState } from "react";

import { useRouter } from "@shared/navigation";

import Button from "@mui/material/Button";
import Add from "@mui/icons-material/Add";
import PrintIcon from "@mui/icons-material/Print";
import QRCode from "qrcode";

import { usePaginatedList, useRestoredPlantId, useTableSort } from "@hooks";
import BoneSkeleton from "@shared/components/BoneSkeleton";
import PageHeader from "@shared/components/PageHeader";
import RefreshButton from "@shared/components/RefreshButton";
import { notify } from "@shared/utils";
import { EmergencyTeamsService } from "@services";
import { EmergencyTeam } from "@interfaces";
import EmergencyTeamsTable, {
  EMERGENCY_TEAM_DEFAULT_SORT,
  EMERGENCY_TEAM_SORT_OPTIONS,
} from "./_components/EmergencyTeamsTable";
import FiltersEmergencyTeams, {
  DEFAULT_FILTERS_EMERGENCY_TEAMS,
  IFiltersEmergencyTeams,
} from "./_components/FiltersEmergencyTeams";
import { qrPrintItem } from "./_components/qrPrint";
import listBones from "./emergency-teams-list.bones.json";

const EmergencyTeamsPage = () => {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  // Filas ya cargadas por id: la selección puede abarcar varias páginas y
  // la API solo devuelve la actual.
  const [rowsById, setRowsById] = useState<Record<number, EmergencyTeam>>({});
  // Con la planta que restaura su filtro: la primera página sale una vez.
  const restoredPlant = useRestoredPlantId();
  const [filters, setFilters] = useState<IFiltersEmergencyTeams>(() => ({
    ...DEFAULT_FILTERS_EMERGENCY_TEAMS,
    manufacturingPlantId: restoredPlant,
  }));

  const router = useRouter();

  const sort = useTableSort(
    "emergency-teams",
    EMERGENCY_TEAM_SORT_OPTIONS,
    EMERGENCY_TEAM_DEFAULT_SORT,
  );

  const {
    rows: data,
    count,
    pagination,
    isLoading,
    refresh: getData,
  } = usePaginatedList({
    key: "emergency-teams",
    filters,
    sort: sort.sort,
    fetcher: (filters, params) => EmergencyTeamsService.findAllPaginated({ ...filters, ...params }),
  });

  // Cada página recibida se agrega al caché de filas para imprimir.
  const [previousRows, setPreviousRows] = useState(data);
  if (previousRows !== data) {
    setPreviousRows(data);
    setRowsById((prev) => ({ ...prev, ...Object.fromEntries(data.map((row) => [row.id, row])) }));
  }
  const [previousFilters, setPreviousFilters] = useState(filters);
  if (previousFilters !== filters) {
    setPreviousFilters(filters);
    setSelectedIds([]);
  }

  const printQrs = async (rowsToPrint: EmergencyTeam[]) => {
    if (!rowsToPrint.length) {
      notify("Seleccione al menos un registro con QR para imprimir");
      return;
    }

    const rowsWithQr = await Promise.all(
      rowsToPrint.map(async (row) => ({
        ...row,
        generatedQrCode: await QRCode.toDataURL(row.id.toString()),
      })),
    );

    const printWindow = window.open("about:blank", "_blank", "width=900,height=700");

    if (!printWindow) {
      notify("No se pudo abrir la ventana de impresión");
      return;
    }

    const perPage = 9;
    const pages: Array<Array<EmergencyTeam & { generatedQrCode: string }>> = [];
    for (let i = 0; i < rowsWithQr.length; i += perPage) {
      pages.push(rowsWithQr.slice(i, i + perPage));
    }

    const pagesHtml = pages
      .map(
        (pageRows) => `
          <section class="page">
            <div class="grid">
              ${pageRows.map(qrPrintItem).join("")}
            </div>
          </section>
        `,
      )
      .join("");

    printWindow.document.write(`
      <html>
        <head>
          <title>Impresión QR equipos de emergencia</title>
          <style>
            @page {
              size: A4;
              margin: 1cm;
            }

            body {
              margin: 0;
              font-family: Arial, sans-serif;
            }

            .page {
              width: 100%;
              display: block;
              box-sizing: border-box;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .page:not(:last-child) {
              page-break-after: always;
            }

            .grid {
              width: 100%;
              display: grid;
              grid-template-columns: repeat(3, 5cm);
              grid-auto-rows: 7.8cm;
              gap: 0.5cm;
              justify-content: center;
              align-content: start;
            }

            .item {
              width: 5cm;
              height: 7.8cm;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: flex-start;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .qr-box {
              width: 5cm;
              height: 5cm;
              border: 2px solid #000;
              box-sizing: border-box;
              display: flex;
              align-items: center;
              justify-content: center;
              background: #fff;
            }

            .item img {
              width: 4.5cm;
              height: 4.5cm;
              object-fit: contain;
            }

            .qr-meta {
              width: 5cm;
              margin-top: 0.3cm;
              font-size: 8.5pt;
              line-height: 1.3;
            }

            .qr-meta > div {
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }
          </style>
        </head>
        <body>
          ${pagesHtml}
        </body>
      </html>
    `);

    printWindow.document.close();

    // Imprime y cierra desde aquí: antes lo hacía un <script> dentro de la
    // hoja, que la CSP (sin scripts en línea) bloquea.
    //
    // Se espera a que cada QR esté decodificado: una hoja escrita con
    // document.write en about:blank queda "complete" al instante, pero las
    // imágenes (data URL) se decodifican después; se imprimía antes y la
    // vista previa salía con los cuadros vacíos hasta el segundo o tercer
    // intento (ya en caché). Un QR que no decodifique no detiene la impresión.
    const printAndClose = async () => {
      await Promise.all(
        Array.from(printWindow.document.images, (image) => image.decode().catch(() => undefined)),
      );
      printWindow.focus();
      printWindow.print();
      printWindow.close();
    };
    if (printWindow.document.readyState === "complete") void printAndClose();
    else printWindow.addEventListener("load", () => void printAndClose(), { once: true });
  };

  const printSelectedQrs = () => {
    const selectedRows = selectedIds
      .map((id) => rowsById[id])
      .filter((row): row is EmergencyTeam => !!row);
    void printQrs(selectedRows);
  };

  return (
    <>
      <PageHeader title="Equipos de emergencia">
        <Button
          data-dd-action-name="Crear equipo de emergencia"
          variant="contained"
          startIcon={<Add />}
          onClick={() => router.push("/emergency-teams/form")}
        >
          Crear equipo
        </Button>
        <Button
          variant="outlined"
          startIcon={<PrintIcon />}
          onClick={printSelectedQrs}
          disabled={!selectedIds.length}
        >
          Imprimir ({selectedIds.length})
        </Button>
        <RefreshButton onClick={() => getData()} />
      </PageHeader>
      <FiltersEmergencyTeams filters={filters} setFilters={setFilters} count={count} sort={sort} />
      <BoneSkeleton name="emergency-teams-list" bones={listBones} loading={isLoading}>
        <EmergencyTeamsTable
          rows={data}
          selectedIds={selectedIds}
          setSelectedIds={setSelectedIds}
          getData={getData}
          pagination={pagination}
          sorting={sort}
        />
      </BoneSkeleton>
    </>
  );
};

export default EmergencyTeamsPage;
