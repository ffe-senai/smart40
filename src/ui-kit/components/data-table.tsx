import { useUiKitStyles } from "../use-styles.js";

export interface DataTableColumn {
  key: string;
  label: string;
  align?: "left" | "right";
}

export type DataTableRow = Record<string, string | number | boolean | null | undefined>;

export interface DataTableProps {
  columns: DataTableColumn[];
  rows: DataTableRow[];
  caption?: string;
  /** Texto quando não há linhas. */
  empty?: string;
  /** Campo usado como chave da linha. Padrão: índice. */
  rowKey?: string;
  /** Dado desatualizado: as células ficam apagadas. */
  stale?: boolean;
}

/** Tabela de dados no estilo do painel. */
export function DataTable({ columns, rows, caption, empty = "Sem dados", rowKey, stale = false }: DataTableProps) {
  const ref = useUiKitStyles<HTMLDivElement>();
  return (
    <div ref={ref} className="s40-root s40-table-wrap">
      <table className="s40-table" data-stale={stale || undefined}>
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" data-align={column.align}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="s40-table__empty" colSpan={columns.length}>
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row, i) => (
              <tr key={rowKey ? String(row[rowKey]) : i}>
                {columns.map((column) => (
                  <td key={column.key} data-align={column.align}>
                    {row[column.key] === undefined || row[column.key] === null ? "—" : String(row[column.key])}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
