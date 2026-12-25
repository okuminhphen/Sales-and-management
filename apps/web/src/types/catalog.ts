export interface RecommendationProductDto {
  product_id: string;
  name: string;
  description: string;
  price: string;
  images?: string[] | string | null;
  category_name: string;
}
