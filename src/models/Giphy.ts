export type GiphyGifMedia = {
    url: string;
    width: number;
    height: number;
};

export type GiphyGif = {
    id: string;
    original: GiphyGifMedia;
    normal: GiphyGifMedia;
    hd: GiphyGifMedia;
    preview: GiphyGifMedia;
};
