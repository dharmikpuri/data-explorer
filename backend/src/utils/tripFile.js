import { createWriteStream } from "node:fs";
import { access, mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { asyncBufferFromFile, parquetMetadataAsync, parquetRead } from "hyparquet";
import { compressors } from "hyparquet-compressors";

import { DATA_DIR, DATASET_URL } from "../config/dataset.js";

// Downloads the parquet file once and reuses it after that.
export const getTripFile = async () => {
  const target = path.join(DATA_DIR, path.basename(new URL(DATASET_URL).pathname));

  try {
    await access(target);
    return target;
  } catch {
    // not downloaded yet
  }

  console.log(`Downloading ${DATASET_URL}`);
  await mkdir(DATA_DIR, { recursive: true });

  const response = await fetch(DATASET_URL);

  if (!response.ok) throw new Error(`Dataset download failed with status ${response.status}`);

  // Write to a temp name first so an interrupted download is never mistaken for the real file.
  const partial = `${target}.${process.pid}.part`;

  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
  await rename(partial, target);

  return target;
};

// Yields raw rows one at a time. Only one row group (about 1M rows) is held in memory.
export async function* readTrips(filename) {
  const file = await asyncBufferFromFile(filename);
  const metadata = await parquetMetadataAsync(file);
  let groupStart = 0;

  for (const group of metadata.row_groups) {
    const groupEnd = groupStart + Number(group.num_rows);
    const columns = {};

    await parquetRead({
      file,
      metadata,
      compressors,
      rowStart: groupStart,
      rowEnd: groupEnd,
      onChunk: ({ columnName, columnData, rowStart }) => {
        columns[columnName] ??= [];
        columns[columnName].push({ data: columnData, start: rowStart, end: rowStart + columnData.length });
      },
    });

    const readers = Object.entries(columns).map(([name, chunks]) => ({ name, chunks, current: 0 }));

    for (let index = groupStart; index < groupEnd; index += 1) {
      const row = {};

      for (const reader of readers) {
        while (index >= reader.chunks[reader.current].end) reader.current += 1;
        const chunk = reader.chunks[reader.current];

        row[reader.name] = chunk.data[index - chunk.start];
      }

      yield row;
    }

    groupStart = groupEnd;
  }
}
