export const DELETE_STALE_TAILORING_GENERATION_REPLAY_SQL = `
  DELETE FROM resume_idempotency_keys
  WHERE scope = ?
    AND key = ?
    AND status = 200
    AND (
      NOT json_valid(response_json)
      OR CASE WHEN json_valid(response_json) THEN
        json_extract(response_json, '$.status') = 'ready'
        AND json_array_length(response_json, '$.suggestions') > 0
        AND (
          EXISTS (
            SELECT 1
            FROM json_each(response_json, '$.suggestions') AS cached_suggestion
            WHERE NOT EXISTS (
              SELECT 1
              FROM suggestions AS saved_suggestion
              WHERE saved_suggestion.analysis_id = ?
                AND saved_suggestion.id = json_extract(cached_suggestion.value, '$.id')
            )
          )
          OR (
            json_type(response_json, '$.versionId') = 'text'
            AND NOT EXISTS (
              SELECT 1
              FROM versions AS saved_version
              WHERE saved_version.analysis_id = ?
                AND saved_version.id = json_extract(response_json, '$.versionId')
                AND saved_version.status <> 'deleted'
            )
          )
        )
      ELSE 0 END
    )
`;
