import {
  encodeAidevopsDatasetId,
  encodeAidevopsItemRef,
  encodeKnowledgeItemRef,
  parseDatasetId,
  parseDatasetItemRef,
} from '../dataset-source';

describe('dataset source refs', () => {
  it('round-trips Aidevops dataset and item references', () => {
    const datasetId = encodeAidevopsDatasetId('12', 'v 1');
    expect(parseDatasetId(datasetId)).toEqual({
      source: 'aidevops',
      id: '12',
      version: 'v 1',
    });

    const itemId = encodeAidevopsItemRef({
      datasetId: '12',
      version: 'v 1',
      segment: 'train',
      rowIndex: '9',
    });
    expect(parseDatasetItemRef(itemId)).toEqual({
      source: 'aidevops',
      datasetId: '12',
      version: 'v 1',
      segment: 'train',
      itemId: '9',
    });
  });

  it('round-trips knowledge references and legacy document/chunk ids', () => {
    const itemId = encodeKnowledgeItemRef({
      datasetId: 'kb-1',
      documentId: 'doc-1',
      chunkId: 'chunk-1',
    });
    expect(parseDatasetItemRef(itemId)).toMatchObject({
      source: 'knowledge',
      datasetId: 'kb-1',
      itemId: 'doc-1::chunk-1',
    });
    expect(parseDatasetItemRef('doc-2::chunk-2')).toMatchObject({
      source: 'knowledge',
      itemId: 'doc-2::chunk-2',
    });
  });
});
