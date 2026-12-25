/** SQL for the choices of one SKU, in the order its product shows them. Expects `product_variants` under the given alias. */
export const variantChoicesSql = (variant: string): string => `COALESCE((
    SELECT jsonb_agg(jsonb_build_object('code', o.code, 'label', o.label, 'value', x.label) ORDER BY o.sort_order, o.id)
    FROM variant_values picked
    JOIN product_options o ON o.store_id = picked.store_id AND o.id = picked.option_id
    JOIN product_option_values x ON x.store_id = picked.store_id AND x.id = picked.value_id
    WHERE picked.store_id = ${variant}.store_id AND picked.product_id = ${variant}.product_id AND picked.variant_id = ${variant}.id
), '[]')`;
