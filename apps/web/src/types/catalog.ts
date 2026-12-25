export interface SizeDto {
  id: string;
  name: string;
  variantId?: string;
}

export interface CreateSizeInput {
  name: string;
}

export interface UpdateSizeInput extends CreateSizeInput {
  id: string;
}

export interface RecommendationProductDto {
  product_id: string;
  name: string;
  description: string;
  price: string;
  images?: string[] | string | null;
  category_name: string;
}
