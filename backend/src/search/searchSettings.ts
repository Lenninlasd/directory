// add-directory-assistant design D-8: one value per embedding model, the same in every environment.

/** The embedding model. Changing it means running the embeddings command and the retrieval cases again. */
export const EMBEDDING_MODEL = 'voyage-4';

/** The size of each embedding, as declared by the `vector(1024)` columns of migrations 013 and 014. */
export const EMBEDDING_DIMENSIONS = 1024;

/**
 * The lowest cosine similarity at which a row counts as related by meaning (semantic-search spec,
 * "Minimum similarity"). Measured with the retrieval cases (add-directory-assistant design, "Retrieval cases").
 */
export const MIN_SIMILARITY = 0.4;
